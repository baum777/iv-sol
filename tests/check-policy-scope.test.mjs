import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, sep } from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import {
  forbiddenTokenViolations,
  contextPercentViolations,
  elysiumContextViolations,
  requiredContentViolations,
  walkElysium,
  audit,
  SOL_DOC_REQUIRED,
  SOL_UI_REQUIRED_INDEX,
  SOL_UI_REQUIRED_ROOM
} from "../check-policy-scope.mjs";

test("forbidden tokens are reported with path and line", () => {
  const files = [{ path: "room.js", content: "const x = 1\nconst split = \"20:80\"\n" }];
  const v = forbiddenTokenViolations(files, ["20:80"]);
  assert.equal(v.length, 1);
  assert.equal(v[0].path, "room.js");
  assert.equal(v[0].line, 2);
  assert.equal(v[0].token, "20:80");
});

test("wallet ids need word boundaries", () => {
  const files = [{ path: "index.html", content: "const a = \"123456789ABCDEFGHJKLMNPQRSTUVWXYZ\"\n" }];
  assert.deepEqual(forbiddenTokenViolations(files, ["W00", "W01"]), []);
});

test("elysium percentages are only flagged in creator context", () => {
  const clean = [{ path: "index.html", content: "const w = \"width: 8%\"\n" }];
  assert.deepEqual(contextPercentViolations(clean), []);
  const dirty = [{ path: "room.js", content: "creator fee share is 56 % of revenue\n" }];
  assert.equal(contextPercentViolations(dirty).length, 1);
});

test("eighteen percent is not read as eight percent", () => {
  const files = [{ path: "room.js", content: "creator revenue share 18 %\n" }];
  assert.deepEqual(contextPercentViolations(files), []);
});

test("required content reports every missing string", () => {
  const file = { path: "docs/SOL_LAUNCH_FEE_POLICY.md", content: "20 % Owner\n" };
  const v = requiredContentViolations(file, ["20 % Owner", "DISTINCTION"]);
  assert.equal(v.length, 1);
  assert.equal(v[0].token, "DISTINCTION");
});

test("audit reports no violations on the real sol tree", () => {
  const result = audit("sol", process.cwd());
  assert.deepEqual(result.violations, []);
});

test("audit reports a violation when a sol surface carries an elysium token", () => {
  const root = join(process.cwd(), "tests", ".tmp-audit");
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  mkdirSync(join(root, "api"), { recursive: true });
  mkdirSync(join(root, "lib"), { recursive: true });
  for (const name of ["index.html", "room.js", "room.css", "launch-fee-policy.js", "api/observatory.js", "api/desk.js", "lib/public-v2.ts", "observatory-config.json", "vercel.json"]) {
    writeFileSync(join(root, name), "ok\n");
  }
  writeFileSync(join(root, "room.js"), "const split = \"20:80\"\n");
  const result = audit("sol", root);
  rmSync(root, { recursive: true, force: true });
  assert.ok(result.violations.some((v) => v.token === "20:80"));
});

test("walkElysium recurses, skips node_modules and dot-directories, filters extensions", (t) => {
  const root = mkdtempSync(join(tmpdir(), "policy-scope-walk-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "docs", "nested"), { recursive: true });
  mkdirSync(join(root, "node_modules", "pkg"), { recursive: true });
  mkdirSync(join(root, ".cache"), { recursive: true });
  writeFileSync(join(root, "docs", "nested", "note.md"), "nested note\n");
  writeFileSync(join(root, "node_modules", "pkg", "leak.md"), "uses 20/60/20\n");
  writeFileSync(join(root, ".cache", "leak.md"), "uses 20/60/20\n");
  writeFileSync(join(root, "logo.png"), "uses 20/60/20\n");
  const files = walkElysium(root);
  assert.deepEqual(files.map((f) => f.path.split(sep).join("/")), ["docs/nested/note.md"]);
  assert.equal(files[0].content, "nested note\n");
});

test("audit reports a violation when an elysium file carries a sol token", (t) => {
  const root = mkdtempSync(join(tmpdir(), "policy-scope-elysium-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "docs", "policy.md"), "clean line\nthe split is 20/60/20\n");
  const result = audit("elysium", root);
  assert.equal(result.checked, 1);
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].path.split(sep).join("/"), "docs/policy.md");
  assert.equal(result.violations[0].line, 2);
  assert.equal(result.violations[0].token, "20/60/20");
});

test("audit reports a violation when the elysium root does not exist", () => {
  const root = join(tmpdir(), "policy-scope-missing-" + process.pid + "-" + Date.now());
  const result = audit("elysium", root);
  assert.equal(result.checked, 0);
  assert.equal(result.violations.length, 1);
  assert.deepEqual(Object.keys(result.violations[0]).sort(), ["line", "path", "token"]);
  assert.equal(result.violations[0].token, "root missing");
});

test("cli exits 1 on a violation and 0 on a clean run", (t) => {
  const root = mkdtempSync(join(tmpdir(), "policy-scope-cli-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "clean"), { recursive: true });
  writeFileSync(join(root, "clean", "policy.md"), "nothing forbidden here\n");
  mkdirSync(join(root, "dirty"), { recursive: true });
  writeFileSync(join(root, "dirty", "policy.md"), "the split is 20/60/20\n");
  const script = fileURLToPath(new URL("../check-policy-scope.mjs", import.meta.url));
  const run = (dir) => spawnSync(process.execPath, [script, "--side", "elysium", "--root", dir], { encoding: "utf8" });
  const clean = run(join(root, "clean"));
  assert.equal(clean.status, 0, clean.stderr);
  const dirty = run(join(root, "dirty"));
  assert.equal(dirty.status, 1, dirty.stderr);
  const missing = run(join(root, "does-not-exist"));
  assert.equal(missing.status, 1, missing.stderr);
});

test("the policy document must carry the distinction sentence", () => {
  const file = {
    path: "docs/SOL_LAUNCH_FEE_POLICY.md",
    content: "20 % Owner\n60 % Handelskapital\n20 % Inferenzbudget\n"
  };
  const v = requiredContentViolations(file, SOL_DOC_REQUIRED);
  assert.ok(v.some((e) => e.token.includes("20/56/16/8")));
});

test("a missing policy document is a violation", () => {
  const v = requiredContentViolations(null, SOL_DOC_REQUIRED, "docs/SOL_LAUNCH_FEE_POLICY.md");
  assert.equal(v.length, 1);
  assert.equal(v[0].token, "file missing");
});

test("the panel keeps the legacy reference label and the launch block", () => {
  const index = {
    path: "index.html",
    content: "Legacy v3.1 reference Current allocation remains unverified id=\"launch-fees\" /launch-fee-policy.js"
  };
  assert.deepEqual(requiredContentViolations(index, SOL_UI_REQUIRED_INDEX), []);
});

test("the panel renderer is required to read the policy module", () => {
  const room = { path: "room.js", content: "function render(){}" };
  const v = requiredContentViolations(room, SOL_UI_REQUIRED_ROOM);
  assert.equal(v.length, 2);
});

test("elysium flags a copied sol allocation share in context", () => {
  const unrelated = [{ path: "docs/report.md", content: "reserve model W02-60 %/50 %\n" }];
  assert.deepEqual(elysiumContextViolations(unrelated), []);
  const boundary = [{ path: "docs/report.md", content: "creator revenue share 160 %\n" }];
  assert.deepEqual(elysiumContextViolations(boundary), []);
  const copied = [{ path: "docs/policy.md", content: "| Owner 20% | Trading capital 60% | Inference 20% |\n" }];
  const v = elysiumContextViolations(copied);
  assert.equal(v.length, 1);
  assert.equal(v[0].token, "60 %");
});

test("audit reports a violation for a copied sol allocation table on the elysium side", (t) => {
  const root = mkdtempSync(join(tmpdir(), "policy-scope-elysium-table-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "docs", "policy.md"), "| Owner 20% | Trading capital 60% | Inference 20% |\n");
  const result = audit("elysium", root);
  assert.equal(result.checked, 1);
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].token, "60 %");
});

test("audit reports a violation when the elysium root exists but holds no scannable file", (t) => {
  const root = mkdtempSync(join(tmpdir(), "policy-scope-elysium-empty-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const result = audit("elysium", root);
  assert.equal(result.checked, 0);
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].token, "root empty");
});

test("cli prints through a symlinked path and never exits 0 without running", (t) => {
  const root = mkdtempSync(join(tmpdir(), "policy-scope-link-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = fileURLToPath(new URL("..", import.meta.url));
  const link = join(root, "linked-repo");
  symlinkSync(repo, link, "dir");
  const script = join(link, "check-policy-scope.mjs");
  mkdirSync(join(root, "clean"), { recursive: true });
  writeFileSync(join(root, "clean", "policy.md"), "nothing forbidden here\n");
  mkdirSync(join(root, "dirty"), { recursive: true });
  writeFileSync(join(root, "dirty", "policy.md"), "the split is 20/60/20\n");
  const run = (dir) => spawnSync(process.execPath, [script, "--side", "elysium", "--root", dir], { encoding: "utf8" });
  const clean = run(join(root, "clean"));
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /policy-scope: clean on side elysium \(1 files checked\)/);
  const dirty = run(join(root, "dirty"));
  assert.equal(dirty.status, 1, dirty.stderr);
  assert.match(dirty.stderr, /20\/60\/20/);
});

const SOL_SURFACES = [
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

function solFixture(root, over) {
  for (const dir of ["api", "lib", "docs"]) mkdirSync(join(root, dir), { recursive: true });
  for (const name of SOL_SURFACES) writeFileSync(join(root, name), "ok\n");
  writeFileSync(join(root, "index.html"), over.index ?? SOL_UI_REQUIRED_INDEX.join(" ") + "\n");
  writeFileSync(join(root, "room.js"), over.room ?? SOL_UI_REQUIRED_ROOM.join("\n") + "\n");
  writeFileSync(join(root, "docs", "SOL_LAUNCH_FEE_POLICY.md"), over.doc ?? SOL_DOC_REQUIRED.join("\n") + "\n");
}

test("the complete sol fixture is clean and each pinned rule fires when its content is removed", (t) => {
  const make = (over) => {
    const root = mkdtempSync(join(tmpdir(), "policy-scope-sol-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    solFixture(root, over || {});
    return audit("sol", root);
  };

  const complete = make({});
  assert.equal(complete.checked, 9);
  assert.deepEqual(complete.violations, []);

  const distinction = SOL_DOC_REQUIRED.find((s) => s.startsWith("Die veröffentlichten 20/56/16/8"));
  const withoutDistinction = make({ doc: SOL_DOC_REQUIRED.filter((s) => s !== distinction).join("\n") + "\n" });
  assert.ok(withoutDistinction.violations.some((v) => v.token === distinction), JSON.stringify(withoutDistinction.violations));

  for (const needle of SOL_UI_REQUIRED_INDEX) {
    const withoutIndex = make({ index: SOL_UI_REQUIRED_INDEX.filter((s) => s !== needle).join(" ") + "\n" });
    assert.ok(withoutIndex.violations.some((v) => v.token === needle), needle);
  }

  const withoutRoom = make({ room: "function render(){}\n" });
  assert.ok(withoutRoom.violations.some((v) => v.token === "launchFees"));
});
