import assert from "node:assert/strict";
import { test } from "node:test";
import { findIdentifiers, firstIdentifier, workspaceIssue } from "../shared/identifier";

test("finds an identifier anywhere in a title", () => {
  assert.equal(firstIdentifier("Venue filter in messaging tool EC-2588"), "EC-2588");
  assert.equal(firstIdentifier("EC-2485 Build the feature"), "EC-2485");
  assert.equal(firstIdentifier("Vite 5, other major updatesEC-2496"), "EC-2496");
  assert.equal(firstIdentifier("Fix (COD-1242): ticket PDFs"), "COD-1242");
});

test("ignores lower case, longer runs and trailing letters", () => {
  assert.equal(firstIdentifier("ec-2485-branch-name"), null);
  assert.equal(firstIdentifier("EC-2485a"), null);
  assert.equal(firstIdentifier("1EC-5"), null);
  assert.equal(firstIdentifier("EC-0"), null);
});

test("keeps only known team keys when given", () => {
  const teams = ["COD", "EC"];
  assert.equal(firstIdentifier("Use UTF-8 for EC-12", teams), "EC-12");
  assert.equal(firstIdentifier("ISO-9001 audit", teams), null);
  assert.equal(firstIdentifier("ABEC-1", teams), null);
});

test("lists each identifier once, in order", () => {
  assert.deepEqual(findIdentifiers("EC-1 and COD-2, again EC-1"), ["EC-1", "COD-2"]);
});

test("a link in the workspace's metadata wins over its title", () => {
  const teams = ["COD", "EC"];
  assert.deepEqual(workspaceIssue("Fix EC-1", "cod-7", teams), { identifier: "COD-7", source: "link" });
  assert.deepEqual(workspaceIssue("Fix EC-1", false, teams), { identifier: null, source: "link" });
  assert.deepEqual(workspaceIssue("Fix EC-1", undefined, teams), { identifier: "EC-1", source: "title" });
  assert.deepEqual(workspaceIssue("Fix EC-1", "not an issue", teams), {
    identifier: "EC-1",
    source: "title",
  });
  assert.deepEqual(workspaceIssue("Cleanup", null, teams), { identifier: null, source: null });
});
