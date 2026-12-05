import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getIntegrationStatus,
  runTestFile,
  shouldFailRegressionGate,
} from "../scripts/run-storefront-regression.mjs";

const suite = "live-api-contract-verification.test.ts";

test("suite subprocess receives the same API target as the preflight", () => {
  let invocation;
  const result = runTestFile(suite, (...args) => {
    invocation = args;
    return "All checks passed\n";
  });

  assert.equal(result.passed, true);
  assert.equal(invocation[0], process.execPath);
  assert.deepEqual(invocation[1].slice(0, 2), ["--import", "tsx"]);
  assert.equal(invocation[2].env.API_BASE_URL,
    process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api/v1");
});

test("a suite blocked after preflight is not counted as passed", () => {
  const result = runTestFile(suite, () => "STATUS: BLOCKED (Live backend unavailable)\n");
  assert.equal(result.passed, false);
  assert.equal(result.blocked, true);
  assert.equal(getIntegrationStatus([result]), "BLOCKED");
});

test("partial integration completion remains BLOCKED", () => {
  assert.equal(getIntegrationStatus([
    { passed: true },
    { passed: false, blocked: true },
  ]), "BLOCKED");
});

test("an empty integration run cannot certify PASS", () => {
  assert.equal(getIntegrationStatus([]), "BLOCKED");
});

test("every integration suite must complete for PASS", () => {
  assert.equal(getIntegrationStatus([{ passed: true }, { passed: true }]), "PASS");
});

test("real integration failures take precedence over blocked suites", () => {
  assert.equal(getIntegrationStatus([
    { passed: true },
    { passed: false, blocked: true },
    { passed: false, error: "Assertion failed" },
  ]), "FAIL");
});

test("a failing subprocess cannot hide behind an earlier BLOCKED marker", () => {
  const result = runTestFile(suite, () => {
    throw Object.assign(new Error("Process exited with code 1"), {
      status: 1,
      stdout: "STATUS: BLOCKED\n",
      stderr: "AssertionError: unexpected failure",
    });
  });
  assert.equal(result.passed, false);
  assert.equal(result.blocked, false);
  assert.match(result.error, /AssertionError/);
  assert.equal(getIntegrationStatus([result]), "FAIL");
});

test("explicit failed assertions in a successful process still fail the suite", () => {
  const result = runTestFile(suite, () => "FAIL: 1\n");
  assert.equal(result.passed, false);
  assert.equal(getIntegrationStatus([result]), "FAIL");
});

test("required integration rejects both blocked suites and unavailable preflight", () => {
  assert.equal(shouldFailRegressionGate("PASS", "PASS", "BLOCKED", true), true);
  assert.equal(shouldFailRegressionGate("PASS", "PASS", "BLOCKED (connection refused)", true), true);
  assert.equal(shouldFailRegressionGate("PASS", "PASS", "PASS", true), false);
});

test("optional offline runs retain BLOCKED reporting without hiding other failures", () => {
  assert.equal(shouldFailRegressionGate("PASS", "PASS", "BLOCKED", false), false);
  assert.equal(shouldFailRegressionGate("FAIL", "PASS", "BLOCKED", false), true);
  assert.equal(shouldFailRegressionGate("PASS", "FAIL", "BLOCKED", false), true);
  assert.equal(shouldFailRegressionGate("PASS", "PASS", "FAIL", false), true);
});
