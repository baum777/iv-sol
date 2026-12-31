"use strict"
/* Launch-specific creator-fee policy for the Solana launch.
   Scope-bound: these constants never apply to Elysium creator revenue.
   Loaded as a classic script before /room.js and exposed as a global.
   The module.exports guard exists only so Node tests can require() it. */
;(function (root) {
  const policy = {
    policyId: "sol-launch-creator-fee",
    policyVersion: 1,
    scope: "sol-launch",
    chain: "solana",
    assets: { intake: "ZEC", distribution: "USDC" },
    basis: "eligible Creator Fees, netto nach dokumentierten Kosten",
    source: "Owner-Entscheidung 2026-12-30, Launch-Konfiguration",
    buckets: [
      { id: "owner", label: "Owner", pct: 20 },
      { id: "trading", label: "Handelskapital", pct: 60 },
      { id: "inference", label: "Inferenzbudget", pct: 20 }
    ]
  };

  const total = (candidate = policy) =>
    candidate.buckets.reduce((n, b) => n + b.pct, 0);

  const validate = (candidate = policy) => {
    if (!candidate || typeof candidate !== "object") return ["policy must be an object"];
    const errors = [];
    if (candidate.scope !== "sol-launch") errors.push("scope must be sol-launch");
    if (candidate.policyId !== "sol-launch-creator-fee") errors.push("policyId must be sol-launch-creator-fee");
    if (!Number.isInteger(candidate.policyVersion) || candidate.policyVersion < 1) {
      errors.push("policyVersion must be a positive integer");
    }
    if (!Array.isArray(candidate.buckets)) {
      errors.push("buckets must be an array");
      return errors;
    }
    if (candidate.buckets.length !== 3) errors.push("exactly three buckets are required");
    if (candidate.buckets.map((b) => b.id).join() !== "owner,trading,inference") {
      errors.push("bucket ids must be owner,trading,inference");
    }
    if (!candidate.buckets.every((b) => Number.isInteger(b.pct) && b.pct > 0)) {
      errors.push("every share must be a positive integer");
    }
    if (total(candidate) !== 100) errors.push("shares must sum to 100, got " + total(candidate));
    return errors;
  };

  const view = (candidate = policy) => ({
    policyId: candidate.policyId,
    policyVersion: candidate.policyVersion,
    scope: candidate.scope,
    chain: candidate.chain,
    assets: { intake: candidate.assets.intake, distribution: candidate.assets.distribution },
    basis: candidate.basis,
    source: candidate.source,
    scopeLabel: "SOL launch policy",
    rows: candidate.buckets.map((b) => ({ id: b.id, label: b.label, pct: b.pct })),
    total: total(candidate),
    receipts: null
  });

  const api = { policy, total, validate, view };
  root.SOL_LAUNCH_FEE_POLICY = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
