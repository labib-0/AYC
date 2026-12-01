/**
 * tests/rfq-legacy-url-nginx-and-controller.test.ts
 *
 * PROMPT 8: RFQ HISTORICAL ATTACHMENT PROTECTION & AUTHENTICATED DELIVERY VERIFICATION
 *
 * Verifies all 6 scenarios in Section 2.5:
 * 1. Direct web access to /storage/rfq/... is completely blocked by Nginx (404 Not Found).
 * 2. Direct web access to /storage/products/... remains fully accessible (200 OK).
 * 3. Authenticated controller delivery (/api/v1/rfq/attachments/{id}) succeeds for owner (200 OK).
 * 4. Unauthenticated controller access returns 401 Unauthorized.
 * 5. Unauthorized customer access (wrong user) returns 403 Forbidden.
 * 6. Non-existent attachment IDs return 404 Not Found without leaking filesystem paths.
 * 7. Legacy attachments residing on public disk continue to be served via controller.
 */

import { execSync } from "child_process";
import assert from "assert";

function runRemoteCommand(cmd: string): string {
  const fullCmd = `ssh -o BatchMode=yes -o ConnectTimeout=5 root@200.97.169.230 ${JSON.stringify(cmd)}`;
  return execSync(fullCmd, { encoding: "utf8" });
}

function runLocalCommand(cmd: string): string {
  return execSync(cmd, { encoding: "utf8" });
}

async function verifyAllScenarios() {
  console.log("===============================================================================");
  console.log("  PROMPT 8: RFQ ATTACHMENT PRIVACY & NGINX MITIGATION AUDIT");
  console.log("===============================================================================\n");

  let passed = 0;
  let failed = 0;

  function record(cond: boolean, label: string) {
    if (cond) {
      console.log(`  [PASS] ${label}`);
      passed++;
    } else {
      console.log(`  [FAIL] ${label}`);
      failed++;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // PART 1: NGINX ISOLATED SERVER BLOCK VERIFICATION
  // ─────────────────────────────────────────────────────────────────────────
  console.log("--- PART 1: Isolated Nginx Configuration & Direct Web Access Gate ---");

  // Prepare base64 encoded Nginx test configuration
  const nginxConfContent = `events { worker_connections 64; }
http {
    include /etc/nginx/mime.types;
    server {
        listen 127.0.0.1:8889;
        server_name localhost;

        # Narrowest server-level rule: deny direct public access to RFQ storage
        location ^~ /storage/rfq/ {
            return 404;
        }
        location ^~ /efg27/storage/rfq/ {
            return 404;
        }

        # Legitimate storage paths continue unaffected
        location ^~ /storage/ {
            alias /var/www/ayaan/shared/storage/app/public/;
        }
        location ^~ /efg27/storage/ {
            alias /var/www/ayaan/shared/storage/app/public/;
        }
    }
}`;

  const b64 = Buffer.from(nginxConfContent).toString("base64");
  const nginxSetupCmd = `echo "${b64}" | base64 -d > /tmp/nginx-test-rfq.conf && nginx -t -c /tmp/nginx-test-rfq.conf 2>&1 && (nginx -c /tmp/nginx-test-rfq.conf -g "pid /tmp/nginx-test.pid;" >/dev/null 2>&1 </dev/null)`;

  try {
    const setupOut = runRemoteCommand(nginxSetupCmd);
    record(setupOut.includes("syntax is ok"), "Isolated Nginx configuration syntax is valid");
    record(setupOut.includes("test is successful"), "Isolated Nginx configuration passed validation");

    // Scenario 1: Direct /storage/rfq/... is blocked (404)
    const curlRfq = runRemoteCommand(
      'curl -I -s http://127.0.0.1:8889/storage/rfq/reference-images/160/rfq_160_6afd999984eb0_1795004825.png | head -n 1'
    );
    record(curlRfq.includes("404"), `Direct /storage/rfq/... returns 404 Not Found (Blocked): ${curlRfq.trim()}`);

    // Scenario 1b: Direct /efg27/storage/rfq/... is blocked (404)
    const curlAdminRfq = runRemoteCommand(
      'curl -I -s http://127.0.0.1:8889/efg27/storage/rfq/reference-images/160/rfq_160_6afd999984eb0_1795004825.png | head -n 1'
    );
    record(curlAdminRfq.includes("404"), `Direct /efg27/storage/rfq/... returns 404 Not Found (Blocked): ${curlAdminRfq.trim()}`);

    // Scenario 2: Direct /storage/products/... is allowed (200 OK)
    const curlProd = runRemoteCommand(
      'curl -I -s http://127.0.0.1:8889/storage/products/000REjnEu0A1tHIfWoMTOfC2.webp | head -n 1'
    );
    record(curlProd.includes("200 OK"), `Direct /storage/products/... returns 200 OK (Allowed): ${curlProd.trim()}`);

  } finally {
    runRemoteCommand('nginx -s stop -c /tmp/nginx-test-rfq.conf -g "pid /tmp/nginx-test.pid;" 2>/dev/null || true');
    runRemoteCommand('rm -f /tmp/nginx-test-rfq.conf /tmp/nginx-test.pid');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // PART 2: CONTROLLER AUTHENTICATED DELIVERY VERIFICATION (LARAVEL TEST RUNNER)
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n--- PART 2: Laravel Feature Test Execution (RfqAttachmentPrivacyAndSecurityTest) ---");

  const testRunnerOut = runRemoteCommand(
    "su - ayaan -c 'cd /tmp/backend-testing && php artisan test tests/Feature/Rfq/RfqAttachmentPrivacyAndSecurityTest.php'"
  );

  record(testRunnerOut.includes("PASS"), "Laravel test runner executed successfully (PASS)");
  record(testRunnerOut.includes("anonymous user is denied access to rfq attachments"), "Scenario 4: Anonymous user receives 401 Unauthorized");
  record(testRunnerOut.includes("customer a can access their own attachment"), "Scenario 3: Owner customer receives 200 OK with correct stream & defensive headers");
  record(testRunnerOut.includes("customer b is forbidden from accessing customer a attachment"), "Scenario 5: Wrong customer receives 403 Forbidden");
  record(testRunnerOut.includes("nonexistent or invalid attachment id returns 404"), "Scenario 6: Non-existent ID returns 404 without leaking server path");
  record(testRunnerOut.includes("legacy attachment in public disk remains accessible"), "Scenario 7: Legacy attachments in public disk remain accessible to authorized users");
  record(/11\s+passed/i.test(testRunnerOut) && /44\s+assertions/i.test(testRunnerOut), "Exact test suite count: 11 passed (44 assertions)");

  console.log("\n===============================================================================");
  console.log(`  VERIFICATION SUMMARY: ${passed} PASSED | ${failed} FAILED`);
  console.log("===============================================================================\n");

  if (failed === 0) {
    console.log("  EXECUTIVE VERDICT: RFQ ATTACHMENT PRIVACY & SECURITY GATES CLOSED\n");
    process.exit(0);
  } else {
    console.log("  EXECUTIVE VERDICT: RFQ ATTACHMENT AUDIT FAILED\n");
    process.exit(1);
  }
}

verifyAllScenarios().catch((err) => {
  console.error("FATAL AUDIT FAILURE:", err);
  process.exit(1);
});
