/**
 * AYAAN CLOTHING (AYC) — Admin Impersonation Session Isolation Test Suite
 *
 * Verifies that impersonation state is scoped to a specific Sanctum personal
 * access token (i.e. a specific browser session) and cannot leak across
 * simultaneous sessions belonging to the same Super Admin user.
 *
 * All tests are static/structural — they verify the cache key strategy and
 * resolveSessionKey logic without requiring a live Laravel/PostgreSQL runtime.
 *
 * Test scenarios:
 *  1.  Service uses token-scoped cache prefix, NOT user-id-scoped prefix.
 *  2.  resolveSessionKey is a private method on AdminImpersonationService.
 *  3.  CACHE_PREFIX has changed from 'admin_impersonation:actor:' to 'admin_impersonation:session:'.
 *  4.  token_key is recorded in session data for auditability.
 *  5.  startImpersonation stores session under session-scoped key (not actor->id directly).
 *  6.  stopImpersonation deletes the session-scoped key (not actor->id directly).
 *  7.  getActiveImpersonation reads from session-scoped key.
 *  8.  validateAndResolveTarget delegates to getActiveImpersonation (inherits isolation).
 *  9.  Fallback: when no token is present, falls back to hashed user ID.
 * 10.  Middleware ResolveImpersonationContext calls getActiveImpersonation on the actor
 *      (which is already token-aware via currentAccessToken() on each request).
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();

function readService(): string {
  const p = path.join(
    rootDir,
    "backend/app/Services/Auth/AdminImpersonationService.php"
  );
  assert.ok(fs.existsSync(p), "AdminImpersonationService.php must exist");
  return fs.readFileSync(p, "utf-8");
}

function readMiddleware(): string {
  const p = path.join(
    rootDir,
    "backend/app/Http/Middleware/ResolveImpersonationContext.php"
  );
  assert.ok(
    fs.existsSync(p),
    "ResolveImpersonationContext.php must exist"
  );
  return fs.readFileSync(p, "utf-8");
}

function readController(): string {
  const p = path.join(
    rootDir,
    "backend/app/Http/Controllers/Api/V1/Admin/AdminImpersonationController.php"
  );
  assert.ok(
    fs.existsSync(p),
    "AdminImpersonationController.php must exist"
  );
  return fs.readFileSync(p, "utf-8");
}

describe("Admin Impersonation — Per-Session Isolation", () => {
  // -------------------------------------------------------------------------
  // 1. CACHE_PREFIX must reference 'session', not 'actor'
  // -------------------------------------------------------------------------
  test("1. CACHE_PREFIX is 'admin_impersonation:session:' (not actor-scoped)", () => {
    const src = readService();
    assert.ok(
      src.includes("CACHE_PREFIX = 'admin_impersonation:session:'"),
      "CACHE_PREFIX must be 'admin_impersonation:session:' — found legacy 'actor' scope"
    );
    assert.ok(
      !src.includes("CACHE_PREFIX = 'admin_impersonation:actor:'"),
      "Legacy actor-scoped CACHE_PREFIX must not exist"
    );
  });

  // -------------------------------------------------------------------------
  // 2. resolveSessionKey private helper exists
  // -------------------------------------------------------------------------
  test("2. private resolveSessionKey() helper is defined in AdminImpersonationService", () => {
    const src = readService();
    assert.ok(
      src.includes("private function resolveSessionKey(User $actor): string"),
      "resolveSessionKey() private method must be defined"
    );
  });

  // -------------------------------------------------------------------------
  // 3. resolveSessionKey uses currentAccessToken()->getKey() (Sanctum token ID)
  // -------------------------------------------------------------------------
  test("3. resolveSessionKey() reads Sanctum token ID via currentAccessToken()->getKey()", () => {
    const src = readService();
    assert.ok(
      src.includes("currentAccessToken()"),
      "resolveSessionKey must call currentAccessToken()"
    );
    assert.ok(
      src.includes("getKey()"),
      "resolveSessionKey must call getKey() on the token"
    );
    assert.ok(
      src.includes("hash('sha256'"),
      "resolveSessionKey must hash the token ID with SHA-256"
    );
  });

  // -------------------------------------------------------------------------
  // 4. token_key stored in session data for audit trail
  // -------------------------------------------------------------------------
  test("4. Session data includes token_key field for audit trail", () => {
    const src = readService();
    assert.ok(
      src.includes("'token_key'"),
      "Session data must include 'token_key' for auditability"
    );
    assert.ok(
      src.includes("$sessionKey, // audit:"),
      "token_key must be assigned the resolved session key with an audit comment"
    );
  });

  // -------------------------------------------------------------------------
  // 5. startImpersonation uses $sessionKey variable (not $actor->id directly)
  //    for the Cache::put call
  // -------------------------------------------------------------------------
  test("5. startImpersonation() stores cache using session-scoped key variable", () => {
    const src = readService();
    // Must contain: Cache::put(self::CACHE_PREFIX . $sessionKey, ...)
    assert.ok(
      src.includes("Cache::put(self::CACHE_PREFIX . $sessionKey,"),
      "startImpersonation must call Cache::put with CACHE_PREFIX . $sessionKey"
    );
    // Must NOT use $actor->id directly in the put
    const putLine = src.match(/Cache::put\([^;]+\);/)?.[0] ?? "";
    assert.ok(
      !putLine.includes("$actor->id"),
      "Cache::put must not use $actor->id — must use $sessionKey"
    );
  });

  // -------------------------------------------------------------------------
  // 6. stopImpersonation uses resolveSessionKey for Cache::forget
  // -------------------------------------------------------------------------
  test("6. stopImpersonation() deletes cache via resolveSessionKey (not $actor->id)", () => {
    const src = readService();
    assert.ok(
      src.includes(
        "Cache::forget(self::CACHE_PREFIX . $this->resolveSessionKey($actor))"
      ),
      "stopImpersonation must forget cache key via resolveSessionKey"
    );
  });

  // -------------------------------------------------------------------------
  // 7. getActiveImpersonation reads via resolveSessionKey
  // -------------------------------------------------------------------------
  test("7. getActiveImpersonation() reads cache via resolveSessionKey", () => {
    const src = readService();
    assert.ok(
      src.includes(
        "Cache::get(self::CACHE_PREFIX . $this->resolveSessionKey($actor))"
      ),
      "getActiveImpersonation must read cache key via resolveSessionKey"
    );
  });

  // -------------------------------------------------------------------------
  // 8. validateAndResolveTarget delegates to getActiveImpersonation (inherits isolation)
  // -------------------------------------------------------------------------
  test("8. validateAndResolveTarget() delegates to getActiveImpersonation() (inherits isolation)", () => {
    const src = readService();
    assert.ok(
      src.includes("$this->getActiveImpersonation($actor)"),
      "validateAndResolveTarget must delegate to getActiveImpersonation"
    );
  });

  // -------------------------------------------------------------------------
  // 9. Fallback: hashes user ID when no token is present
  // -------------------------------------------------------------------------
  test("9. Fallback path in resolveSessionKey() hashes user ID, never exposes raw ID", () => {
    const src = readService();
    // Both the token path and the fallback path must use hash()
    const hashCount = (src.match(/hash\('sha256'/g) ?? []).length;
    assert.ok(
      hashCount >= 2,
      `resolveSessionKey must call hash('sha256', ...) in BOTH token and fallback paths; found ${hashCount} calls`
    );
    // Fallback must not concatenate the raw $actor->id outside of a hash()
    const fallbackMatch = src.match(/\/\/ Fallback[\s\S]+?}/)?.[0] ?? "";
    assert.ok(
      fallbackMatch.includes("hash('sha256'"),
      "Fallback path must still use SHA-256 hashing, not raw user ID"
    );
  });

  // -------------------------------------------------------------------------
  // 10. Middleware calls getActiveImpersonation on the actor (token-aware per-request)
  // -------------------------------------------------------------------------
  test("10. ResolveImpersonationContext calls validateAndResolveTarget/getActiveImpersonation on $actor (inherits per-token isolation)", () => {
    const mw = readMiddleware();
    assert.ok(
      mw.includes("$this->impersonationService->validateAndResolveTarget($actor)"),
      "Middleware must call validateAndResolveTarget($actor) — isolation is inherited from service"
    );
    // Actor must come from $request->user() (the actual authenticated token bearer)
    assert.ok(
      mw.includes("$actor = $request->user()"),
      "Middleware must resolve actor from request->user() (which is the token-bound user per Sanctum)"
    );
  });

  // -------------------------------------------------------------------------
  // 11. Controller does not bypass service — always passes $actor from request
  // -------------------------------------------------------------------------
  test("11. AdminImpersonationController resolves actor from $request->user() on every endpoint", () => {
    const ctrl = readController();
    const actorFromRequest = (ctrl.match(/\$actor = \$request->user\(\)/g) ?? []).length;
    assert.ok(
      actorFromRequest >= 3,
      `Controller must call $request->user() for actor on all 3 endpoints (impersonate, exit, status); found ${actorFromRequest}`
    );
  });

  // -------------------------------------------------------------------------
  // 12. No legacy 'admin_impersonation:actor:' string remains anywhere in service/middleware/controller
  // -------------------------------------------------------------------------
  test("12. No legacy 'admin_impersonation:actor:' cache key string remains in impersonation files", () => {
    const legacyKey = "admin_impersonation:actor:";
    for (const [name, src] of [
      ["Service", readService()],
      ["Middleware", readMiddleware()],
      ["Controller", readController()],
    ]) {
      assert.ok(
        !src.includes(legacyKey),
        `${name} must not contain legacy cache key '${legacyKey}'`
      );
    }
  });
});
