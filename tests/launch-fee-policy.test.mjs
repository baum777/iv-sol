import test from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url);
const api = require("../launch-fee-policy.js");

const clone = () => JSON.parse(JSON.stringify(api.policy));

test("shares are 20/60/20 on exactly three buckets", () => {
  assert.deepEqual(api.policy.buckets.map((b) => [b.id, b.pct]), [
    ["owner", 20],
    ["trading", 60],
    ["inference", 20]
  ]);
  assert.equal(api.total(), 100);
});

test("policy is bound to the Solana launch scope", () => {
  assert.equal(api.policy.scope, "sol-launch");
  assert.equal(api.policy.policyId, "sol-launch-creator-fee");
  assert.equal(api.policy.policyVersion, 1);
  assert.equal(api.policy.chain, "solana");
  assert.deepEqual(api.policy.assets, { intake: "ZEC", distribution: "USDC" });
});

test("validate reports no errors for the shipped policy", () => {
  assert.deepEqual(api.validate(), []);
});

test("validate rejects shares that do not sum to 100", () => {
  const broken = clone();
  broken.buckets[1].pct = 61;
  assert.ok(api.validate(broken).some((e) => e.includes("sum to 100")));
});

test("validate rejects a foreign scope", () => {
  const broken = clone();
  broken.scope = "elysium";
  assert.ok(api.validate(broken).some((e) => e.includes("scope")));
});

test("validate rejects missing or renamed buckets", () => {
  const shorter = clone();
  shorter.buckets.pop();
  assert.ok(api.validate(shorter).some((e) => e.includes("three buckets")));
  const renamed = clone();
  renamed.buckets[0].id = "developer";
  assert.ok(api.validate(renamed).some((e) => e.includes("bucket ids")));
});

test("view mirrors the buckets and reports no published receipts", () => {
  const v = api.view();
  assert.deepEqual(v.rows, [
    { id: "owner", label: "Owner", pct: 20 },
    { id: "trading", label: "Handelskapital", pct: 60 },
    { id: "inference", label: "Inferenzbudget", pct: 20 }
  ]);
  assert.equal(v.total, 100);
  assert.equal(v.scopeLabel, "SOL launch policy");
  assert.equal(v.receipts, null);
});

test("validate rejects a non-object candidate", () => {
  assert.deepEqual(api.validate(null), ["policy must be an object"]);
  assert.deepEqual(api.validate("sol-launch"), ["policy must be an object"]);
});

test("validate rejects buckets that are not an array", () => {
  const broken = clone();
  broken.buckets = null;
  assert.deepEqual(api.validate(broken), ["buckets must be an array"]);
});

test("validate rejects a foreign policy id", () => {
  const broken = clone();
  broken.policyId = "elysium-creator-fee";
  assert.ok(api.validate(broken).some((e) => e.includes("policyId")));
});

test("validate rejects a non-integer policy version", () => {
  const broken = clone();
  broken.policyVersion = 1.5;
  assert.ok(api.validate(broken).some((e) => e.includes("policyVersion")));
});

test("validate rejects shares that are not positive integers", () => {
  const zero = clone();
  zero.buckets[0].pct = 0;
  assert.ok(api.validate(zero).some((e) => e.includes("positive integer")));
  const fractional = clone();
  fractional.buckets[0].pct = 19.5;
  assert.ok(api.validate(fractional).some((e) => e.includes("positive integer")));
});

test("total and view accept an explicit candidate", () => {
  const candidate = clone();
  candidate.buckets[0].pct = 30;
  candidate.buckets[1].pct = 50;
  assert.equal(api.total(candidate), 100);
  const v = api.view(candidate);
  assert.deepEqual(v.rows.map((r) => r.pct), [30, 50, 20]);
  assert.equal(v.total, 100);
  assert.deepEqual(api.validate(candidate), []);
});
