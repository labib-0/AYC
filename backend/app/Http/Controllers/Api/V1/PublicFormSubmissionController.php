<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\ApiController;
use App\Models\CmsFormSubmission;
use App\Models\CmsPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class PublicFormSubmissionController extends ApiController
{
    /**
     * Submit response to a published CMS Form section.
     * POST /api/v1/public/forms/{formKey}/submissions
     */
    public function submit(Request $request, string $formKey): JsonResponse
    {
        $cleanFormKey = trim($formKey);
        if (empty($cleanFormKey)) {
            return $this->error('Form identifier is required.', Response::HTTP_BAD_REQUEST);
        }

        // Anti-spam 1: Request size limit (< 64KB)
        $contentLength = $request->header('Content-Length');
        $rawContent = $request->getContent();
        if (($contentLength && (int) $contentLength > 65536) || strlen($rawContent) > 65536) {
            return $this->error('Request payload exceeds maximum permitted size (64KB).', Response::HTTP_REQUEST_ENTITY_TOO_LARGE);
        }

        // Anti-spam 2: Honeypot check (hidden field _ayc_hp_email)
        $honeypot = $request->input('_ayc_hp_email');
        if (!empty($honeypot)) {
            // Silently discard spam without persisting
            return $this->success(null, 'Thank you! Your response has been submitted successfully.');
        }

        // Idempotency: Require a valid client-supplied idempotency key
        $idempotencyKey = $request->header('X-Idempotency-Key') ?: $request->input('idempotency_key');
        if (empty($idempotencyKey) || !is_string($idempotencyKey) || strlen(trim($idempotencyKey)) < 16 || strlen(trim($idempotencyKey)) > 128) {
            return $this->error('A valid idempotency key (16-128 characters) is required for submission.', Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        $cleanIdempotencyKey = trim($idempotencyKey);

        // Locate published CMS page containing this formKey
        $targetPage = null;
        $targetSection = null;

        if ($request->filled('page_id')) {
            $candidatePage = CmsPage::published()->find($request->input('page_id'));
            if ($candidatePage && is_array($candidatePage->sections)) {
                foreach ($candidatePage->sections as $section) {
                    if (($section['type'] ?? '') === 'form' && ($section['data']['formKey'] ?? '') === $cleanFormKey) {
                        $targetPage = $candidatePage;
                        $targetSection = $section;
                        break;
                    }
                }
            }
        }

        if (!$targetPage) {
            $publishedPages = CmsPage::published()->select(['id', 'title', 'slug', 'sections'])->get();
            foreach ($publishedPages as $page) {
                if (!is_array($page->sections)) {
                    continue;
                }
                foreach ($page->sections as $section) {
                    if (($section['type'] ?? '') === 'form' && ($section['data']['formKey'] ?? '') === $cleanFormKey) {
                        $targetPage = $page;
                        $targetSection = $section;
                        break 2;
                    }
                }
            }
        }

        if (!$targetPage || !$targetSection) {
            return $this->notFound('Form not found or is currently unavailable.');
        }

        // Verify section visibility
        if (($targetSection['is_visible'] ?? true) === false) {
            return $this->notFound('Form not found or is currently unavailable.');
        }

        $formSectionData = $targetSection['data'] ?? [];
        $authoritativeFields = $formSectionData['fields'] ?? [];

        if (!is_array($authoritativeFields) || empty($authoritativeFields)) {
            return $this->error('This form does not have any active questions.', Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (count($authoritativeFields) > 50) {
            return $this->error('Form exceeds maximum permitted question count (50).', Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $incomingResponses = $request->input('responses');
        if (!is_array($incomingResponses)) {
            $incomingResponses = [];
        }

        if (count($incomingResponses) > 50) {
            return $this->error('Submission exceeds maximum permitted answer count (50).', Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Map authoritative fields by ID
        $fieldMap = [];
        $fieldLabels = [];
        foreach ($authoritativeFields as $field) {
            $fId = $field['id'] ?? '';
            if ($fId) {
                $fieldMap[$fId] = $field;
                $fieldLabels[$fId] = $field['label'] ?? 'Question';
            }
        }

        // Reject unknown field IDs submitted in responses
        foreach (array_keys($incomingResponses) as $submittedFieldId) {
            if (!array_key_exists($submittedFieldId, $fieldMap)) {
                return $this->error(
                    "Unknown or invalid form field identifier: '{$submittedFieldId}'.",
                    Response::HTTP_UNPROCESSABLE_ENTITY
                );
            }
        }

        // Validate each field against server authoritative definition
        $validationErrors = [];
        $sanitizedResponses = [];
        $submitterEmail = null;
        $submitterName = null;

        foreach ($authoritativeFields as $field) {
            $fId = $field['id'];
            $fType = $field['type'] ?? 'short_text';
            $fLabel = $field['label'] ?? 'Question';
            $isRequired = !empty($field['required']);
            $val = $incomingResponses[$fId] ?? null;

            $hasValue = !is_null($val) && $val !== '' && !(is_array($val) && empty($val)) && !($fType === 'checkbox' && empty($val));

            if ($isRequired && !$hasValue) {
                $validationErrors[$fId] = "Field '{$fLabel}' is required.";
                continue;
            }

            if ($hasValue) {
                switch ($fType) {
                    case 'short_text':
                        if (!is_string($val)) {
                            $validationErrors[$fId] = "Field '{$fLabel}' must be text.";
                        } elseif (mb_strlen($val) > 255) {
                            $validationErrors[$fId] = "Field '{$fLabel}' cannot exceed 255 characters.";
                        } else {
                            $sanitizedResponses[$fId] = trim($val);
                            if (is_null($submitterName) && (str_contains(strtolower($fLabel), 'name') || empty($submitterName))) {
                                $submitterName = mb_substr(trim($val), 0, 255);
                            }
                        }
                        break;

                    case 'email':
                        if (!is_string($val) || !filter_var(trim($val), FILTER_VALIDATE_EMAIL)) {
                            $validationErrors[$fId] = "Field '{$fLabel}' must be a valid email address.";
                        } elseif (mb_strlen($val) > 255) {
                            $validationErrors[$fId] = "Field '{$fLabel}' cannot exceed 255 characters.";
                        } else {
                            $cleanEmail = strtolower(trim($val));
                            $sanitizedResponses[$fId] = $cleanEmail;
                            if (is_null($submitterEmail)) {
                                $submitterEmail = $cleanEmail;
                            }
                        }
                        break;

                    case 'phone':
                        if (!is_string($val)) {
                            $validationErrors[$fId] = "Field '{$fLabel}' must be a valid phone number.";
                        } else {
                            $cleanPhone = trim($val);
                            if (mb_strlen($cleanPhone) < 7 || mb_strlen($cleanPhone) > 30 || !preg_match('/^[0-9+\-()\s.]+$/', $cleanPhone)) {
                                $validationErrors[$fId] = "Field '{$fLabel}' contains an invalid telephone number format.";
                            } else {
                                $sanitizedResponses[$fId] = $cleanPhone;
                            }
                        }
                        break;

                    case 'paragraph':
                        if (!is_string($val)) {
                            $validationErrors[$fId] = "Field '{$fLabel}' must be text.";
                        } elseif (mb_strlen($val) > 10000) {
                            $validationErrors[$fId] = "Field '{$fLabel}' cannot exceed 10000 characters.";
                        } else {
                            $sanitizedResponses[$fId] = trim($val);
                        }
                        break;

                    case 'dropdown':
                    case 'single_choice':
                        $allowedValues = array_column($field['options'] ?? [], 'value');
                        if (!is_string($val) || !in_array($val, $allowedValues, true)) {
                            $validationErrors[$fId] = "Selected choice for '{$fLabel}' is invalid.";
                        } else {
                            $sanitizedResponses[$fId] = $val;
                        }
                        break;

                    case 'multiple_choice':
                        $allowedValues = array_column($field['options'] ?? [], 'value');
                        if (!is_array($val)) {
                            $validationErrors[$fId] = "Field '{$fLabel}' must be a list of selections.";
                        } elseif (count($val) > 50) {
                            $validationErrors[$fId] = "Selections for '{$fLabel}' cannot exceed 50 choices.";
                        } else {
                            foreach ($val as $selectedOpt) {
                                if (!in_array($selectedOpt, $allowedValues, true)) {
                                    $validationErrors[$fId] = "Invalid option '{$selectedOpt}' for '{$fLabel}'.";
                                    break;
                                }
                            }
                            if (!isset($validationErrors[$fId])) {
                                $sanitizedResponses[$fId] = array_values(array_unique($val));
                            }
                        }
                        break;

                    case 'checkbox':
                        $sanitizedResponses[$fId] = filter_var($val, FILTER_VALIDATE_BOOLEAN);
                        break;

                    default:
                        $validationErrors[$fId] = "Unsupported field type '{$fType}' for '{$fLabel}'.";
                        break;
                }
            }
        }

        if (!empty($validationErrors)) {
            return $this->error('Validation failed for one or more fields.', Response::HTTP_UNPROCESSABLE_ENTITY, $validationErrors);
        }

        // Idempotency: Check if this idempotency key was already submitted
        $existing = CmsFormSubmission::where('idempotency_key', $cleanIdempotencyKey)->first();
        if ($existing) {
            $existingResponses = $existing->responses ?? [];
            $isSameForm = ($existing->form_key === $cleanFormKey);
            $isSamePayload = $isSameForm && ($existingResponses == $sanitizedResponses);

            if ($isSamePayload) {
                // Idempotent retry: return original success response
                return $this->success(
                    [
                        'submission_uuid'   => $existing->uuid,
                        'idempotent_replay' => true,
                    ],
                    $formSectionData['successMessage'] ?? 'Thank you! Your response has been submitted successfully.'
                );
            }

            // Reuse of the same idempotency key with a different form or different payload is a Conflict
            return $this->error(
                'Idempotency key conflict: this key has already been used with a different form or payload.',
                Response::HTTP_CONFLICT
            );
        }

        $ip = $request->ip() ?? '127.0.0.1';

        // Persist submission with database unique constraint protection against concurrent duplicates
        try {
            $submission = CmsFormSubmission::create([
                'uuid'            => (string) Str::uuid(),
                'idempotency_key' => $cleanIdempotencyKey,
                'form_key'        => $cleanFormKey,
                'page_id'         => $targetPage->id,
                'section_id'      => $targetSection['id'] ?? null,
                'form_title'      => $formSectionData['title'] ?? 'Form Submission',
                'responses'       => $sanitizedResponses,
                'field_labels'    => $fieldLabels,
                'submitter_name'  => $submitterName,
                'submitter_email' => $submitterEmail,
                'status'          => CmsFormSubmission::STATUS_NEW,
                'ip_address'      => $ip,
                'user_agent'      => mb_substr((string) $request->userAgent(), 0, 500),
                'submitted_at'    => now(),
            ]);
        } catch (\Throwable $e) {
            // Concurrent submission attempt with same key: re-query and return replay or conflict
            $existing = CmsFormSubmission::where('idempotency_key', $cleanIdempotencyKey)->first();
            if ($existing) {
                $existingResponses = $existing->responses ?? [];
                $isSameForm = ($existing->form_key === $cleanFormKey);
                $isSamePayload = $isSameForm && ($existingResponses == $sanitizedResponses);

                if ($isSamePayload) {
                    return $this->success(
                        [
                            'submission_uuid'   => $existing->uuid,
                            'idempotent_replay' => true,
                        ],
                        $formSectionData['successMessage'] ?? 'Thank you! Your response has been submitted successfully.'
                    );
                }

                return $this->error(
                    'Idempotency key conflict: this key has already been used with a different form or payload.',
                    Response::HTTP_CONFLICT
                );
            }

            throw $e;
        }

        return $this->success(
            [
                'submission_uuid'   => $submission->uuid,
                'idempotent_replay' => false,
            ],
            $formSectionData['successMessage'] ?? 'Thank you! Your response has been submitted successfully.'
        );
    }
}

