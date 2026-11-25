<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\ApiController;
use App\Models\Order;
use App\Models\OrderStatusEvent;
use App\Models\Payment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class PaymentWebhookController extends ApiController
{
    private const SUCCEEDED_EVENTS = [
        'payment.succeeded',
        'charge.succeeded',
        'payment_intent.succeeded',
    ];

    private const FAILED_EVENTS = [
        'payment.failed',
        'charge.failed',
        'payment_intent.payment_failed',
    ];

    private const STRIPE_TOLERANCE_SECONDS = 300;

    /**
     * POST /api/v1/payments/webhook
     * Handles payment provider asynchronous webhooks (fail-closed signature & amount verification).
     */
    public function handle(Request $request): JsonResponse
    {
        // 1. Fail closed when webhook verification secret is not configured.
        $webhookSecret = trim((string) (
            config('services.stripe.webhook_secret')
            ?: config('services.payment_webhook.secret')
            ?: ''
        ));

        if ($webhookSecret === '') {
            Log::error('Payment webhook rejected: webhook verification secret is not configured.', [
                'ip' => $request->ip(),
            ]);

            return $this->error('Payment webhook verification is not configured.', 503);
        }

        // 2. Enforce strict constant-time signature verification before parsing or mutating state.
        $stripeSignature = trim((string) ($request->header('Stripe-Signature') ?? ''));
        $genericSignature = trim((string) ($request->header('X-Webhook-Signature') ?? ''));

        if ($stripeSignature === '' && $genericSignature === '') {
            return $this->forbidden('Missing webhook signature');
        }

        $rawContent = $request->getContent();
        if (!$this->hasValidSignature($stripeSignature, $genericSignature, $rawContent, $webhookSecret)) {
            Log::warning('Payment webhook rejected: invalid signature.', [
                'ip' => $request->ip(),
            ]);

            return $this->forbidden('Invalid webhook signature');
        }

        // 3. Validate explicit event type against allowlisted payment lifecycle events.
        $eventType = trim((string) ($request->input('event') ?? $request->input('type') ?? ''));
        if ($eventType === '') {
            return $this->error('Missing webhook event type', 400);
        }

        $isSucceededEvent = in_array($eventType, self::SUCCEEDED_EVENTS, true);
        $isFailedEvent = in_array($eventType, self::FAILED_EVENTS, true);

        if (!$isSucceededEvent && !$isFailedEvent) {
            return $this->error('Unsupported webhook event type', 422);
        }

        // 4. Validate required correlation identifiers.
        $transactionId = trim((string) ($request->input('transaction_id') ?? $request->input('data.object.id') ?? ''));
        $orderNumber = trim((string) ($request->input('order_number') ?? $request->input('data.object.metadata.order_number') ?? ''));

        if ($orderNumber === '' && $transactionId === '') {
            return $this->error('Missing order or transaction identifier', 400);
        }

        if ($transactionId === '') {
            return $this->error('Missing transaction identifier', 400);
        }

        // 5. Parse & validate currency and normalized USD amount prior to DB locking/writes.
        $rawCurrency = $request->input('currency') ?? $request->input('data.object.currency');
        $currency = strtoupper(trim((string) ($rawCurrency ?? '')));

        if ($isSucceededEvent && $currency === '') {
            return $this->error('Missing payment currency', 422);
        }

        [$amountValid, $normalizedAmount] = $this->extractNormalizedUsdAmount($request);
        if (!$amountValid || ($isSucceededEvent && ($normalizedAmount === null || $normalizedAmount <= 0.0))) {
            return $this->error('Missing or invalid payment amount', 422);
        }

        // 6. Execute locked authoritative verification and idempotent settlement.
        $provider = $stripeSignature !== '' || $request->has('data.object') ? 'stripe' : 'webhook';

        $outcome = DB::transaction(function () use (
            $orderNumber,
            $transactionId,
            $eventType,
            $currency,
            $normalizedAmount,
            $isSucceededEvent,
            $provider,
            $request
        ): array {
            $existingTxn = Payment::where('transaction_id', $transactionId)->lockForUpdate()->first();

            $order = $orderNumber !== ''
                ? Order::where('order_number', $orderNumber)->lockForUpdate()->first()
                : null;

            if (!$order && $existingTxn?->order_id) {
                $order = Order::where('id', $existingTxn->order_id)->lockForUpdate()->first();
            }

            if (!$order) {
                return ['status' => 404, 'message' => 'Order not found for webhook'];
            }

            if ($existingTxn && (int) $existingTxn->order_id !== (int) $order->id) {
                return ['status' => 422, 'message' => 'Transaction identifier belongs to a different order'];
            }

            $orderCurrency = strtoupper(trim((string) ($order->currency ?: 'USD')));
            if ($currency !== '' && $currency !== $orderCurrency) {
                return ['status' => 422, 'message' => 'Webhook currency does not match order currency'];
            }

            if ($isSucceededEvent) {
                if ($existingTxn && $existingTxn->status === 'succeeded') {
                    return ['status' => 200, 'message' => 'Webhook event already processed', 'data' => ['already_processed' => true]];
                }

                $orderStatusLower = strtolower((string) $order->status);
                if (in_array($orderStatusLower, ['cancelled', 'refunded', 'returned'], true)) {
                    return ['status' => 422, 'message' => 'Order status does not permit payment settlement'];
                }

                if (strtolower((string) $order->payment_status) === 'paid') {
                    return ['status' => 422, 'message' => 'Order has already been settled'];
                }

                $authoritative = $order->calculateAuthoritativeTotal();
                $expectedTotal = round(
                    (float) $authoritative['customer_collectible_total'] + (float) ($order->other_charges ?? 0.0),
                    2
                );
                $expectedPayable = max(0.0, round($expectedTotal - (float) ($order->paid_amount ?? 0.0), 2));

                if ($expectedPayable <= 0.0 || abs($normalizedAmount - $expectedPayable) > 0.01) {
                    return ['status' => 422, 'message' => 'Payment amount does not match authoritative order payable total'];
                }

                try {
                    $order->decrementInventory($order->user_id, "Payment settled via webhook for order #{$order->order_number}");
                } catch (\RuntimeException $e) {
                    return ['status' => 422, 'message' => $e->getMessage()];
                }

                $order->refresh();
                $details = is_array($order->payment_details)
                    ? $order->payment_details
                    : (json_decode((string) $order->payment_details, true) ?: []);

                $newPaidAmount = round((float) ($order->paid_amount ?? 0.0) + $normalizedAmount, 2);
                $newBalanceDue = max(0.0, round($expectedTotal - $newPaidAmount, 2));

                $order->update([
                    'payment_status' => 'paid',
                    'status' => in_array($orderStatusLower, ['pending', 'order_placed'], true) ? 'processing' : $order->status,
                    'total_amount' => $expectedTotal,
                    'paid_amount' => $newPaidAmount,
                    'balance_due' => $newBalanceDue,
                    'payment_confirmed_at' => $order->payment_confirmed_at ?? now(),
                    'payment_details' => array_merge($details, [
                        'payment_status' => 'PAID',
                        'transaction_id' => $transactionId,
                        'paid_amount' => $newPaidAmount,
                        'balance_due' => $newBalanceDue,
                        'webhook_verified' => true,
                    ]),
                ]);

                Payment::updateOrCreate(
                    ['order_id' => $order->id, 'transaction_id' => $transactionId],
                    [
                        'customer_id' => $order->user_id,
                        'provider' => $provider,
                        'payment_method' => $order->payment_method ?: $provider,
                        'amount' => $normalizedAmount,
                        'currency' => $orderCurrency,
                        'status' => 'succeeded',
                        'confirmed_at' => now(),
                        'payload' => $this->sanitizedWebhookMetadata($request, $eventType, $transactionId, $normalizedAmount, $orderCurrency),
                    ]
                );

                OrderStatusEvent::create([
                    'order_id' => $order->id,
                    'user_id' => $order->user_id,
                    'event_type' => 'payment_succeeded',
                    'message' => 'Payment confirmed via verified webhook callback.',
                ]);

                return ['status' => 200, 'message' => 'Webhook processed successfully'];
            }

            // Failed payment event handling — never downgrade an already paid/terminal order.
            if (strtolower((string) $order->payment_status) === 'paid') {
                return ['status' => 200, 'message' => 'Ignored failure webhook for already paid order'];
            }

            if ($existingTxn && $existingTxn->status === 'failed') {
                return ['status' => 200, 'message' => 'Webhook failure event already processed', 'data' => ['already_processed' => true]];
            }

            $order->update(['payment_status' => 'failed']);

            Payment::updateOrCreate(
                ['order_id' => $order->id, 'transaction_id' => $transactionId],
                [
                    'customer_id' => $order->user_id,
                    'provider' => $provider,
                    'payment_method' => $order->payment_method ?: $provider,
                    'amount' => $normalizedAmount ?? 0.00,
                    'currency' => $orderCurrency,
                    'status' => 'failed',
                    'payload' => $this->sanitizedWebhookMetadata($request, $eventType, $transactionId, $normalizedAmount, $orderCurrency),
                ]
            );

            OrderStatusEvent::create([
                'order_id' => $order->id,
                'user_id' => $order->user_id,
                'event_type' => 'payment_failed',
                'message' => 'Payment transaction failed or declined.',
            ]);

            return ['status' => 200, 'message' => 'Webhook processed successfully'];
        });

        if ($outcome['status'] === 404) {
            return $this->notFound($outcome['message']);
        }

        if ($outcome['status'] >= 400) {
            return $this->error($outcome['message'], $outcome['status']);
        }

        return $this->success($outcome['data'] ?? null, $outcome['message']);
    }

    /**
     * Verify Stripe-Signature (t=...,v1=...) or X-Webhook-Signature HMAC-SHA256 in constant time.
     */
    private function hasValidSignature(
        string $stripeSignature,
        string $genericSignature,
        string $rawContent,
        string $webhookSecret
    ): bool {
        if ($stripeSignature !== '') {
            $timestamp = null;
            $v1Signatures = [];

            foreach (explode(',', $stripeSignature) as $part) {
                $kv = explode('=', trim($part), 2);
                if (count($kv) !== 2) {
                    continue;
                }
                [$key, $val] = [trim($kv[0]), trim($kv[1])];
                if ($key === 't' && ctype_digit($val)) {
                    $timestamp = (int) $val;
                } elseif ($key === 'v1' && preg_match('/^[a-f0-9]{64}$/i', $val)) {
                    $v1Signatures[] = strtolower($val);
                }
            }

            if ($timestamp === null || empty($v1Signatures)) {
                return false;
            }

            if (abs(time() - $timestamp) > self::STRIPE_TOLERANCE_SECONDS) {
                return false;
            }

            $expected = hash_hmac('sha256', "{$timestamp}.{$rawContent}", $webhookSecret);
            foreach ($v1Signatures as $candidate) {
                if (hash_equals($expected, $candidate)) {
                    return true;
                }
            }

            return false;
        }

        if (preg_match('/^(?:sha256=)?([a-f0-9]{64})$/i', $genericSignature, $matches) !== 1) {
            return false;
        }

        $expectedGeneric = hash_hmac('sha256', $rawContent, $webhookSecret);

        return hash_equals($expectedGeneric, strtolower($matches[1]));
    }

    /**
     * Normalize minor-unit cents (Stripe data.object.amount / amount_cents) or USD decimal (amount).
     *
     * @return array{0: bool, 1: ?float}
     */
    private function extractNormalizedUsdAmount(Request $request): array
    {
        $stripeMinor = $request->input('data.object.amount_received') ?? $request->input('data.object.amount');
        if ($stripeMinor !== null && $stripeMinor !== '') {
            if (!is_int($stripeMinor) && !(is_string($stripeMinor) && ctype_digit($stripeMinor))) {
                return [false, null];
            }
            $cents = (int) $stripeMinor;
            return $cents > 0 ? [true, round($cents / 100, 2)] : [false, null];
        }

        $amountCents = $request->input('amount_cents');
        if ($amountCents !== null && $amountCents !== '') {
            if (!is_int($amountCents) && !(is_string($amountCents) && ctype_digit($amountCents))) {
                return [false, null];
            }
            $cents = (int) $amountCents;
            return $cents > 0 ? [true, round($cents / 100, 2)] : [false, null];
        }

        $dollarAmount = $request->input('amount');
        if ($dollarAmount !== null && $dollarAmount !== '') {
            if (!is_numeric($dollarAmount)) {
                return [false, null];
            }
            $usd = round((float) $dollarAmount, 2);
            return $usd > 0.0 ? [true, $usd] : [false, null];
        }

        return [true, null];
    }

    /**
     * Retain minimal non-secret audit metadata on stored Payment rows.
     */
    private function sanitizedWebhookMetadata(
        Request $request,
        string $eventType,
        string $transactionId,
        ?float $amount,
        string $currency
    ): array {
        return array_filter([
            'event_type' => $eventType,
            'transaction_id' => $transactionId,
            'amount_usd' => $amount,
            'currency' => $currency,
            'order_number' => $request->input('order_number') ?? $request->input('data.object.metadata.order_number'),
            'received_at' => now()->toIso8601String(),
        ], static fn ($value) => $value !== null);
    }
}
