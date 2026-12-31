#!/usr/bin/env node
/* Scope guard: keeps Solana launch economics and Elysium economics apart.
   The rule functions are pure and exported for tests; the CLI reads the trees. */
import { readFileSync, readdirSync, existsSync, realpathSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export const SOL_CODE_SURFACES = [
  "index.html",
  "room.js",
  "room.css",
  "launch-fee-policy.js",
  "api/observatory.js",
  "api/desk.js",
  "lib/public-v2.ts",
  "observatory-config.json",
  "vercel.json"
];

export const SOL_FORBIDDEN_TOKENS = [
  "20/56/16/8",
  "20:80",
  "creatorPolicy",
  "profitPolicy",
  "tatd.public-observatory.v2"
];

export const SOL_FORBIDDEN_WALLET_IDS = ["W00", "W01", "W01B", "W01C"];

export const ELYSIUM_EXTENSIONS = [".md", ".ts", ".tsx", ".mjs", ".py", ".json", ".sh", ".css", ".txt"];
export const ELYSIUM_SKIP_DIRS = ["node_modules", ".git", ".next", "dist", "build", "review-artifacts"];
export const ELYSIUM_FORBIDDEN_TOKENS = ["20/60/20", "sol-launch", "SOL launch policy", "launch-fee-policy.js"];

/* The SOL allocation is 20/60/20: a copied table such as
   "| Owner 20% | Trading capital 60% | Inference 20% |" carries none of the
   literals above, so the 60 % share is matched in an allocation context. */
export const ELYSIUM_CONTEXT_PERCENT = /(?:^|[^0-9])60[ ]?%/;
export const ELYSIUM_CONTEXT_WORDS = /creator|revenue|allocation|allokation|gebuehr|gebühr|fee|owner|trading|handelskapital|inferenz|inference/i;

export const SOL_POLICY_DOC = "docs/SOL_LAUNCH_FEE_POLICY.md";
export const SOL_DOC_REQUIRED = [
  "sol-launch-creator-fee",
  "20 % Owner",
  "60 % Handelskapital",
  "20 % Inferenzbudget",
  "Die veröffentlichten 20/56/16/8 gelten unverändert für Elysium-Creator-Revenue und werden durch diese Policy weder ersetzt noch migriert.",
  "kein On-Chain-Anspruch",
  "kein garantiertes Einkommen",
  "kein Renditeversprechen"
];

export const SOL_UI_REQUIRED_INDEX = [
  "Legacy v3.1 reference",
  "Current allocation remains unverified",
  "id=\"launch-fees\"",
  "/launch-fee-policy.js"
];
export const SOL_UI_REQUIRED_ROOM = ["SOL_LAUNCH_FEE_POLICY", "launchFees"];

const CONTEXT_PERCENT = /(?:^|[^0-9])(56|16|8)[ ]?%/;
const CONTEXT_WORDS = /creator|revenue|allocation|allokation|gebuehr|gebühr|fee/i;
const WORD_ONLY = /^[A-Za-z0-9_]+$/;
const WORD_CHAR = /[A-Za-z0-9_]/;

const isWordChar = (c) => c !== "" && WORD_CHAR.test(c);

const hasToken = (line, token) => {
  const wordOnly = WORD_ONLY.test(token);
  let from = 0;
  for (;;) {
    const i = line.indexOf(token, from);
    if (i < 0) return false;
    if (!wordOnly) return true;
    const before = i === 0 ? "" : line[i - 1];
    const after = i + token.length >= line.length ? "" : line[i + token.length];
    if (!isWordChar(before) && !isWordChar(after)) return true;
    from = i + 1;
  }
};

export function forbiddenTokenViolations(files, tokens) {
  const violations = [];
  for (const file of files) {
    file.content.split("\n").forEach((line, index) => {
      for (const token of tokens) {
        if (hasToken(line, token)) violations.push({ path: file.path, line: index + 1, token });
      }
    });
  }
  return violations;
}

export function elysiumContextViolations(files) {
  const violations = [];
  for (const file of files) {
    file.content.split("\n").forEach((line, index) => {
      const match = ELYSIUM_CONTEXT_PERCENT.exec(line);
      if (match && ELYSIUM_CONTEXT_WORDS.test(line)) {
        violations.push({ path: file.path, line: index + 1, token: "60 %" });
      }
    });
  }
  return violations;
}

export function contextPercentViolations(files) {
  const violations = [];
  for (const file of files) {
    file.content.split("\n").forEach((line, index) => {
      const match = CONTEXT_PERCENT.exec(line);
      if (match && CONTEXT_WORDS.test(line)) {
        violations.push({ path: file.path, line: index + 1, token: match[1] + " %" });
      }
    });
  }
  return violations;
}

export function requiredContentViolations(file, required, fallbackPath = "unknown") {
  if (!file) return [{ path: fallbackPath, line: 0, token: "file missing" }];
  return required
    .filter((needle) => !file.content.includes(needle))
    .map((needle) => ({ path: file.path, line: 0, token: needle }));
}

export const byPath = (files, path) => files.find((f) => f.path === path) || null;

const readFile = (root, path) => {
  const full = join(root, path);
  return existsSync(full) ? { path, content: readFileSync(full, "utf8") } : null;
};

export function readSolSurfaces(root) {
  const found = SOL_CODE_SURFACES.map((p) => readFile(root, p));
  return {
    code: found.filter(Boolean),
    missing: SOL_CODE_SURFACES.filter((p, i) => !found[i])
  };
}

export function walkElysium(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (ELYSIUM_SKIP_DIRS.includes(entry.name) || entry.name.startsWith(".")) continue;
        walk(join(dir, entry.name));
      } else if (ELYSIUM_EXTENSIONS.some((ext) => entry.name.endsWith(ext))) {
        const full = join(dir, entry.name);
        files.push({ path: relative(root, full), content: readFileSync(full, "utf8") });
      }
    }
  };
  if (existsSync(root)) walk(root);
  return files;
}

export function audit(side, root) {
  const violations = [];
  let checked = 0;
  if (side === "sol") {
    const surfaces = readSolSurfaces(root);
    for (const path of surfaces.missing) violations.push({ path, line: 0, token: "surface missing" });
    violations.push(...forbiddenTokenViolations(surfaces.code, SOL_FORBIDDEN_TOKENS));
    violations.push(...forbiddenTokenViolations(surfaces.code, SOL_FORBIDDEN_WALLET_IDS));
    violations.push(...contextPercentViolations(surfaces.code));
    const doc = readFile(root, SOL_POLICY_DOC);
    violations.push(...requiredContentViolations(doc, SOL_DOC_REQUIRED, SOL_POLICY_DOC));
    violations.push(...forbiddenTokenViolations(doc ? [doc] : [], SOL_FORBIDDEN_WALLET_IDS));
    violations.push(...requiredContentViolations(byPath(surfaces.code, "index.html"), SOL_UI_REQUIRED_INDEX, "index.html"));
    violations.push(...requiredContentViolations(byPath(surfaces.code, "room.js"), SOL_UI_REQUIRED_ROOM, "room.js"));
    checked = surfaces.code.length;
  } else if (side === "elysium") {
    const rootExists = existsSync(root);
    const files = walkElysium(root);
    if (!rootExists) violations.push({ path: root, line: 0, token: "root missing" });
    else if (!files.length) violations.push({ path: root, line: 0, token: "root empty" });
    violations.push(...forbiddenTokenViolations(files, ELYSIUM_FORBIDDEN_TOKENS));
    violations.push(...elysiumContextViolations(files));
    checked = files.length;
  } else {
    violations.push({ path: "-", line: 0, token: "unknown side " + side });
  }
  return { violations, checked };
}

function main(argv) {
  const arg = (name, fallback) => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
  };
  const side = arg("--side", "sol");
  const root = resolve(arg("--root", here));
  const { violations, checked } = audit(side, root);
  if (violations.length) {
    for (const v of violations) console.error(v.path + ":" + v.line + ": " + v.token);
    console.error("policy-scope: " + violations.length + " violation(s) on side " + side + " (" + checked + " files checked)");
    process.exitCode = 1;
    return;
  }
  console.log("policy-scope: clean on side " + side + " (" + checked + " files checked)");
}

/* Node resolves import.meta.url through symlinks while argv[1] keeps the path
   the caller typed, so both sides are compared as real paths. */
function isMain() {
  if (!process.argv[1]) return false;
  const self = fileURLToPath(import.meta.url);
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(self);
  } catch {
    return resolve(process.argv[1]) === self;
  }
}

if (isMain()) main(process.argv.slice(2));
