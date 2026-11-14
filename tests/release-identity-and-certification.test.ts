/**
 * Release Identity, Health Services & Queue Certification Automated Test Suite
 * 
 * Verifies Section 4 and Section 5 specifications:
 * - Exact 40-character SHA matching (no prefix matching, strict hex validation)
 * - Exact release ID matching
 * - Database, Redis, and Queue service validation
 * - Queue worker liveness, heartbeat and active state validation
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  verifyReleaseIdentity,
  verifyHealthServices,
  verifyQueueWorker,
} from "../scripts/certify-product-storefront-marketing-production-live.mjs";

const VALID_40_HEX_1 = "b35be903c9d5f5d0ad1600dca3ed09bead19fa5f";
const VALID_40_HEX_2 = "54861603e4ae2399dc4a4b1c55cb66b230dd9237";
const VALID_RELEASE_ID = "release_20261114_120808_b35be90";

describe("Release Identity and Production Health Certification Suite", () => {
  // =========================================================================
  // SECTION 4: EXACT RELEASE IDENTITY MATRIX
  // =========================================================================
  describe("Section 4: Exact Commit SHA and Release ID Verification", () => {
    it("Exact identical 40-character SHA -> PASS", () => {
      const healthData = { commit_sha: VALID_40_HEX_1, release_id: VALID_RELEASE_ID };
      const res = verifyReleaseIdentity(healthData, VALID_40_HEX_1);
      assert.strictEqual(res.exactShaVerified, true);
      assert.strictEqual(res.runtimeSha, VALID_40_HEX_1);
    });

    it("One character differs -> FAIL", () => {
      const tampered = VALID_40_HEX_1.slice(0, 39) + (VALID_40_HEX_1[39] === "a" ? "b" : "a");
      const healthData = { commit_sha: tampered, release_id: VALID_RELEASE_ID };
      assert.throws(
        () => verifyReleaseIdentity(healthData, VALID_40_HEX_1),
        /Runtime SHA .* does not exactly match expected SHA/
      );
    });

    it("Short 7-character runtime SHA -> FAIL", () => {
      const shortSha = VALID_40_HEX_1.slice(0, 7);
      const healthData = { commit_sha: shortSha, release_id: VALID_RELEASE_ID };
      assert.throws(
        () => verifyReleaseIdentity(healthData, VALID_40_HEX_1),
        /Runtime commit_sha must be exactly 40 hexadecimal characters/
      );
    });

    it("Full runtime SHA with short expected SHA -> FAIL", () => {
      const shortExpected = VALID_40_HEX_1.slice(0, 7);
      const healthData = { commit_sha: VALID_40_HEX_1, release_id: VALID_RELEASE_ID };
      assert.throws(
        () => verifyReleaseIdentity(healthData, shortExpected),
        /Expected commit SHA must be exactly 40 hexadecimal characters/
      );
    });

    it("Missing runtime SHA -> FAIL", () => {
      const healthData = { release_id: VALID_RELEASE_ID };
      assert.throws(
        () => verifyReleaseIdentity(healthData, VALID_40_HEX_1),
        /Runtime commit_sha must be a string/
      );
    });

    it("Invalid hexadecimal SHA (contains non-hex characters) -> FAIL", () => {
      const invalidHex = "b35be903c9d5f5d0ad1600dca3ed09bead19fa5z"; // 'z' is not hex
      const healthData = { commit_sha: invalidHex, release_id: VALID_RELEASE_ID };
      assert.throws(
        () => verifyReleaseIdentity(healthData, VALID_40_HEX_1),
        /Runtime commit_sha must be exactly 40 hexadecimal characters/
      );
    });

    it("Missing release ID when expected -> FAIL", () => {
      const healthData = { commit_sha: VALID_40_HEX_1 };
      assert.throws(
        () => verifyReleaseIdentity(healthData, VALID_40_HEX_1, VALID_RELEASE_ID),
        /Runtime release_id must be present/
      );
    });

    it("Different release ID -> FAIL", () => {
      const healthData = { commit_sha: VALID_40_HEX_1, release_id: "release_old_20261113_wrong" };
      assert.throws(
        () => verifyReleaseIdentity(healthData, VALID_40_HEX_1, VALID_RELEASE_ID),
        /Runtime release_id .* does not match expected release_id/
      );
    });

    it("Exact release ID -> PASS", () => {
      const healthData = { commit_sha: VALID_40_HEX_1, release_id: VALID_RELEASE_ID };
      const res = verifyReleaseIdentity(healthData, null, VALID_RELEASE_ID);
      assert.strictEqual(res.exactReleaseIdVerified, true);
      assert.strictEqual(res.runtimeReleaseId, VALID_RELEASE_ID);
    });

    it("Prefix matching is rejected even when expected starts with runtime or vice versa", () => {
      const prefix = VALID_40_HEX_1.slice(0, 20) + "00000000000000000000";
      const healthData = { commit_sha: VALID_40_HEX_1 };
      assert.throws(
        () => verifyReleaseIdentity(healthData, prefix),
        /Runtime SHA .* does not exactly match expected SHA/
      );
    });
  });

  // =========================================================================
  // SECTION 5: HEALTH SERVICES & QUEUE WORKER VERIFICATION
  // =========================================================================
  describe("Section 5: Health Services and Queue Worker Liveness", () => {
    const validHealthData = {
      status: "ok",
      database: "ok",
      redis: "ok",
      services: {
        database: "ok",
        cache: "ok",
        queue: "ok",
      },
      queue_workers: [
        {
          pid: 1885955,
          commit_sha: VALID_40_HEX_1,
          release_id: VALID_RELEASE_ID,
          status: "idle",
          active: true,
        },
      ],
    };

    it("All services healthy -> PASS", () => {
      assert.doesNotThrow(() => verifyHealthServices(validHealthData));
    });

    it("Unhealthy database -> FAIL", () => {
      const badDb = { ...validHealthData, database: "error", services: { ...validHealthData.services, database: "error" } };
      assert.throws(() => verifyHealthServices(badDb), /Database connection must be 'ok'/);
    });

    it("Unhealthy Redis/cache -> FAIL", () => {
      const badRedis = { ...validHealthData, redis: "disconnected", services: { ...validHealthData.services, cache: "disconnected" } };
      assert.throws(() => verifyHealthServices(badRedis), /Redis\/cache connection must be 'ok'/);
    });

    it("Unhealthy queue service -> FAIL", () => {
      const badQueue = { ...validHealthData, services: { ...validHealthData.services, queue: "down" } };
      assert.throws(() => verifyHealthServices(badQueue), /Queue service connection must be 'ok'/);
    });

    it("Active idle queue worker -> PASS", () => {
      const worker = verifyQueueWorker(validHealthData, VALID_40_HEX_1, VALID_RELEASE_ID);
      assert.strictEqual(worker.status, "idle");
      assert.strictEqual(worker.active, true);
      assert.strictEqual(worker.pid, 1885955);
    });

    it("Active processing queue worker -> PASS", () => {
      const processingData = {
        ...validHealthData,
        queue_workers: [{ ...validHealthData.queue_workers[0], status: "processing" }],
      };
      const worker = verifyQueueWorker(processingData, VALID_40_HEX_1, VALID_RELEASE_ID);
      assert.strictEqual(worker.status, "processing");
      assert.strictEqual(worker.active, true);
    });

    it("Inactive queue worker (active: false) -> FAIL", () => {
      const inactiveData = {
        ...validHealthData,
        queue_workers: [{ ...validHealthData.queue_workers[0], active: false }],
      };
      assert.throws(() => verifyQueueWorker(inactiveData), /At least one queue worker must have active: true/);
    });

    it("Queue worker with mismatched commit SHA -> FAIL", () => {
      assert.throws(
        () => verifyQueueWorker(validHealthData, VALID_40_HEX_2, VALID_RELEASE_ID),
        /Active queue worker commit_sha .* does not match expected/
      );
    });

    it("Queue worker with mismatched release ID -> FAIL", () => {
      assert.throws(
        () => verifyQueueWorker(validHealthData, VALID_40_HEX_1, "release_wrong_id"),
        /Active queue worker release_id .* does not match expected/
      );
    });

    it("Empty queue workers array -> FAIL", () => {
      const noWorkers = { ...validHealthData, queue_workers: [] };
      assert.throws(() => verifyQueueWorker(noWorkers), /At least one queue worker must be registered/);
    });
  });
});
