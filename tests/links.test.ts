import assert from "node:assert/strict";
import { test } from "node:test";
import { links } from "../server/linear";

const pr = (n: number, status: string) => ({
  title: `feat: thing ${n}`,
  subtitle: null,
  url: `https://github.com/o/r/pull/${n}`,
  sourceType: "github",
  metadata: { status, number: n },
});
const commit = (sha: string) => ({
  title: "feat: thing 1",
  subtitle: "ec-1-branch",
  url: `https://github.com/o/r/commit/${sha}`,
  sourceType: "githubCommit",
  metadata: { status: "open" },
});

test("drops the commits GitHub attaches and keeps each link once, with its PR state", () => {
  const doc = { title: "Spec", subtitle: null, url: "https://slite.com/x", sourceType: null, metadata: null };
  assert.deepEqual(links([commit("a"), pr(1, "draft"), commit("b"), pr(1, "draft"), doc, pr(2, "merged")]), [
    {
      title: "feat: thing 1",
      subtitle: null,
      url: "https://github.com/o/r/pull/1",
      sourceType: "github",
      status: "draft",
    },
    { title: "Spec", subtitle: null, url: "https://slite.com/x", sourceType: null, status: null },
    {
      title: "feat: thing 2",
      subtitle: null,
      url: "https://github.com/o/r/pull/2",
      sourceType: "github",
      status: "merged",
    },
  ]);
});
