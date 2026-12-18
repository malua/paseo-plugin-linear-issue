import assert from "node:assert/strict";
import { test } from "node:test";
import { insertMention, matchMembers, mentionAt } from "../shared/mention";

const member = (name: string, displayName: string) => ({ id: displayName, name, displayName, avatarUrl: null });
const people = [member("Max Deutsch", "m.deutsch"), member("Michaela Huber", "michaela"), member("Lukas Mayr", "malua")];

test("a mention is typed after a space or at the start, not inside a word", () => {
  assert.deepEqual(mentionAt("@", 1), { start: 0, query: "" });
  assert.deepEqual(mentionAt("hi @m.de", 8), { start: 3, query: "m.de" });
  assert.equal(mentionAt("mail@example", 12), null);
  assert.equal(mentionAt("hi @max done", 12), null);
  // the cursor decides, not the end of the text
  assert.deepEqual(mentionAt("@mi and more", 3), { start: 0, query: "mi" });
});

test("people whose names start with the query come first", () => {
  assert.deepEqual(
    matchMembers(people, "m").map((m) => m.displayName),
    ["m.deutsch", "michaela", "malua"],
  );
  assert.deepEqual(matchMembers(people, "mayr").map((m) => m.displayName), ["malua"]);
  assert.deepEqual(matchMembers(people, "chae").map((m) => m.displayName), ["michaela"]);
});

test("picking replaces the typed name and puts the cursor after the space", () => {
  const text = "hi @mi please";
  const mention = mentionAt(text, 6)!;
  const out = insertMention(text, mention, people[1]);
  assert.equal(out.text, "hi @michaela please");
  assert.equal(out.text.slice(0, out.cursor), "hi @michaela ");
});
