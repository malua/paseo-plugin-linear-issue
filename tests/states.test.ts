import assert from "node:assert/strict";
import { test } from "node:test";
import { sortStates } from "../server/linear";

test("lists workflow states in Linear's order: by type, then position", () => {
  const state = (name: string, type: string, position: number) => ({
    id: name,
    name,
    color: "#000",
    type,
    position,
  });
  const sorted = sortStates([
    state("Waiting", "started", 5088),
    state("Won't fix", "canceled", -1061),
    state("Done", "completed", 3),
    state("Triage", "triage", 0),
    state("In Review", "started", 1002),
    state("Duplicate", "duplicate", 5),
    state("Backlog", "backlog", 0),
    state("Todo", "unstarted", 1),
    state("In Progress", "started", 2),
  ]).map((s) => s.name);
  assert.deepEqual(sorted, [
    "Triage",
    "Backlog",
    "Todo",
    "In Progress",
    "In Review",
    "Waiting",
    "Done",
    "Won't fix",
    "Duplicate",
  ]);
});
