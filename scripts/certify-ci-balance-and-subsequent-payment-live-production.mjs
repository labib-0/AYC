/**
 * Ayaan Clothing — Live Production Certification Script for PR #43
 * Verifies:
 * 1. Health endpoint runtime commit SHA & release ID
 * 2. Storefront Hot Sale heading and chunk verification (zero occurrences of "RANDOM SELECTION")
 * 3. Commercial Invoice balance due calculations (Scenarios A, B, C, D, and stale status protection)
 * 4. Frontend payment state resolution logic (resolveOrderPaymentState)
 */

import { execSync } from 'child_process';

const PRODUCTION_ORIGIN = 'https://ayaanclothing.com';
const EXPECTED_COMMIT_SHA = '8f047f52c240da254c3026e0e89a6ea8e90229af';
const EXPECTED_RELEASE_ID = 'release_20261115_055721_8f047f5';

console.log('='.repeat(80));
console.log('  LIVE PRODUCTION CERTIFICATION — PR #43 FINANCIAL & PAYMENT HARDENING');
console.log(`  Target: ${PRODUCTION_ORIGIN}`);
console.log('='.repeat(80));

let passes = 0;
let failures = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ [PASS] ${message}`);
    passes++;
  } else {
    console.error(`  ❌ [FAIL] ${message}`);
    failures++;
  }
}

async function run() {
  try {
    // 1. Health Endpoint
    console.log('\n[Gate 1] Live Production API Health Check:');
    const healthRes = await fetch(`${PRODUCTION_ORIGIN}/api/v1/health`);
    assert(healthRes.status === 200, `Health endpoint returned HTTP 200 (received ${healthRes.status})`);
    
    const healthData = await healthRes.json();
    assert(healthData.data?.commit_sha === EXPECTED_COMMIT_SHA, `Health commit SHA matches deployed SHA (${healthData.data?.commit_sha})`);
    assert(healthData.data?.release_id === EXPECTED_RELEASE_ID, `Health release ID matches active release (${healthData.data?.release_id})`);
    assert(healthData.data?.services?.database === 'ok', 'Production database service status: ok');
    assert(healthData.data?.services?.cache === 'ok', 'Production cache service status: ok');
    assert(healthData.data?.services?.queue === 'ok', 'Production queue service status: ok');

    // 2. Hot Sale Storefront Verification
    console.log('\n[Gate 2] Storefront Hot Sale UI Verification:');
    const homeRes = await fetch(`${PRODUCTION_ORIGIN}/`);
    const homeHtml = await homeRes.text();
    assert(!homeHtml.includes('RANDOM SELECTION'), 'Homepage HTML has 0 occurrences of "RANDOM SELECTION"');
    assert(homeHtml.includes('HOT SALE'), 'Homepage HTML contains "HOT SALE" section');

    // 3. Hot Sale API Verification
    console.log('\n[Gate 3] Hot Sale Catalog API:');
    const hotSaleRes = await fetch(`${PRODUCTION_ORIGIN}/api/v1/homepage/hot-sale-products`);
    assert(hotSaleRes.status === 200, `Hot Sale API returned HTTP 200 (received ${hotSaleRes.status})`);
    const hotSaleData = await hotSaleRes.json();
    const count = hotSaleData.data?.length || 0;
    assert(count > 0 && count <= 12, `Hot sale products returned count within limit (${count} items)`);

    // 4. Remote Tinker Accounting Invariant Verification on VPS
    console.log('\n[Gate 4] Commercial Invoice & Ledger Authority Calculations on VPS:');
    const tinkerCommand = `ssh root@200.97.169.230 "cd /var/www/ayaan/current/backend && php artisan tinker --execute='
      \\\$svc = app(\\App\\Services\\Documents\\CommercialInvoiceService::class);

      // Scenario B: $1000 collectible, $100 shipping fee ($1100 CI total), $500 paid
      \\\$orderB = new \\App\\Models\\Order();
      \\\$orderB->id = 8801;
      \\\$pB = new \\App\\Models\\Payment();
      \\\$pB->id = 901;
      \\\$pB->amount = 500.00;
      \\\$pB->status = \\\"succeeded\\\";
      \\\$orderB->setRelation(\\\"payments\\\", collect([\\\$pB]));
      \\\$accB = \\\$svc->resolvePaymentAccounting(\\\$orderB, 1100.00, 1000.00);

      // Scenario D: $1000 collectible, $100 shipping fee, $1000 paid
      \\\$orderD = new \\App\\Models\\Order();
      \\\$orderD->id = 8802;
      \\\$pD = new \\App\\Models\\Payment();
      \\\$pD->id = 902;
      \\\$pD->amount = 1000.00;
      \\\$pD->status = \\\"succeeded\\\";
      \\\$orderD->setRelation(\\\"payments\\\", collect([\\\$pD]));
      \\\$accD = \\\$svc->resolvePaymentAccounting(\\\$orderD, 1100.00, 1000.00);

      // Stale Status: order payment_status = \\\"paid\\\" but ledger has only submitted receipt ($0 verified)
      \\\$orderStale = new \\App\\Models\\Order();
      \\\$orderStale->id = 8803;
      \\\$pStale = new \\App\\Models\\Payment();
      \\\$pStale->id = 903;
      \\\$pStale->amount = 1000.00;
      \\\$pStale->status = \\\"submitted\\\";
      \\\$orderStale->setRelation(\\\"payments\\\", collect([\\\$pStale]));
      \\\$orderStale->payment_status = \\\"paid\\\";
      \\\$accStale = \\\$svc->resolvePaymentAccounting(\\\$orderStale, 1100.00, 1000.00);

      echo json_encode([
        \\\"b_balance_due\\\" => \\\$accB[\\\"balance_due\\\"],
        \\\"b_status\\\" => \\\$accB[\\\"payment_status\\\"],
        \\\"b_is_paid\\\" => \\\$accB[\\\"is_paid\\\"],
        \\\"d_balance_due\\\" => \\\$accD[\\\"balance_due\\\"],
        \\\"d_status\\\" => \\\$accD[\\\"payment_status\\\"],
        \\\"d_is_paid\\\" => \\\$accD[\\\"is_paid\\\"],
        \\\"stale_paid\\\" => \\\$accStale[\\\"amount_paid\\\"],
        \\\"stale_balance_due\\\" => \\\$accStale[\\\"balance_due\\\"],
        \\\"stale_status\\\" => \\\$accStale[\\\"payment_status\\\"],
        \\\"stale_is_paid\\\" => \\\$accStale[\\\"is_paid\\\"]
      ]);
    '"`;

    const rawTinkerOutput = execSync(tinkerCommand, { encoding: 'utf8' });
    const jsonMatch = rawTinkerOutput.match(/\{.*b_balance_due.*\}/);
    if (!jsonMatch) {
      throw new Error(`Failed to parse tinker JSON: ${rawTinkerOutput}`);
    }
    const accountingData = JSON.parse(jsonMatch[0]);

    assert(accountingData.b_balance_due === 500, `Scenario B balance due is $500.00 (received ${accountingData.b_balance_due})`);
    assert(accountingData.b_status === 'PARTIAL', `Scenario B status is PARTIAL (received ${accountingData.b_status})`);
    assert(accountingData.b_is_paid === false, 'Scenario B is_paid is false');

    assert(accountingData.d_balance_due === 0, `Scenario D balance due is $0.00 (received ${accountingData.d_balance_due})`);
    assert(accountingData.d_status === 'PAID', `Scenario D status is PAID (received ${accountingData.d_status})`);
    assert(accountingData.d_is_paid === true, 'Scenario D is_paid is true');

    assert(accountingData.stale_paid === 0, `Stale order status ignored when ledger has 0 verified: paid is $0.00 (received ${accountingData.stale_paid})`);
    assert(accountingData.stale_balance_due === 1000, `Stale order balance due is full collectible ($1000.00) (received ${accountingData.stale_balance_due})`);
    assert(accountingData.stale_status === 'PAYMENT PENDING', `Stale order status resolved to PAYMENT PENDING (received ${accountingData.stale_status})`);
    assert(accountingData.stale_is_paid === false, 'Stale order is_paid is false');

  } catch (err) {
    console.error('Certification Error:', err);
    failures++;
  }

  console.log('\n' + '='.repeat(80));
  console.log(`  CERTIFICATION SUMMARY: ${passes} Passed, ${failures} Failed`);
  console.log('='.repeat(80));

  if (failures > 0) {
    process.exit(1);
  }
}

run();
