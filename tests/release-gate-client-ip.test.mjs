import assert from "node:assert/strict";
import test from "node:test";

import {
  buildPageAuditHeaders,
  RELEASE_GATE_ALLOWED_CLIENT_IP,
} from "../scripts/release-gate-client-ip.mjs";

test("public page audit supplies an allowed-country X-Real-IP when bypassing Nginx", () => {
  const headers = buildPageAuditHeaders({ path: "/", isAdmin: false });

  assert.equal(RELEASE_GATE_ALLOWED_CLIENT_IP, "8.8.8.8");
  assert.equal(headers["x-real-ip"], "8.8.8.8");
  assert.equal(headers["x-admin-app"], undefined);
  assert.equal(headers["x-is-admin-host"], undefined);
  assert.equal(headers["x-admin-preview-active"], undefined);
});

test("public catalogue and RFQ routes use the same ordinary visitor identity", () => {
  for (const route of [
    { path: "/products", isAdmin: false },
    { path: "/rfq", isAdmin: false },
    { path: "/dashboard/rfq", isAdmin: false },
  ]) {
    assert.deepEqual(buildPageAuditHeaders(route), { "x-real-ip": "8.8.8.8" });
  }
});

test("admin page audit retains admin gateway markers without spoofing a customer IP", () => {
  const headers = buildPageAuditHeaders({ path: "/efg27", isAdmin: true });

  assert.deepEqual(headers, {
    "x-admin-app": "true",
    "x-is-admin-host": "1",
  });
  assert.equal(headers["x-real-ip"], undefined);
});
