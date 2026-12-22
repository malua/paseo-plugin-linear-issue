import assert from "node:assert/strict";
import { test } from "node:test";
import { linear } from "../server/linear";
import { emoji, PICKER } from "../shared/emoji";
import { groupReactions, withReaction } from "../shared/reactions";

const ada = { name: "Ada", isMe: false };
const me = { name: "Me", isMe: true };

test("an emoji shows from its name, its alias or itself, and others as :name:", () => {
  assert.equal(emoji("+1"), "👍");
  assert.equal(emoji("thumbsup"), "👍");
  assert.equal(emoji("👍"), "👍");
  assert.equal(emoji("party-parrot"), ":party-parrot:");
  assert.equal(emoji("constructor"), ":constructor:");
});

test("the picker offers each emoji once", () => {
  assert.equal(new Set(PICKER).size, PICKER.length);
});

test("groups reactions by emoji, aliases together", () => {
  assert.deepEqual(
    groupReactions([
      { emoji: "+1", ...ada },
      { emoji: "tada", ...ada },
      { emoji: "thumbsup", ...me },
    ]),
    [
      { emoji: "+1", by: [ada, me] },
      { emoji: "tada", by: [ada] },
    ],
  );
});

test("adds and takes back only the account's own reaction", () => {
  const before = [{ emoji: "+1", by: [ada] }];
  const added = withReaction(before, "👍", true, "Me");
  assert.deepEqual(added, [{ emoji: "+1", by: [ada, me] }]);
  assert.deepEqual(withReaction(added, "👍", true, "Me"), added);
  assert.deepEqual(withReaction(added, "+1", false, "Me"), before);
  assert.deepEqual(withReaction(before, "+1", false, "Me"), before);
  assert.deepEqual(withReaction([], "🎉", true, "Me"), [{ emoji: "🎉", by: [me] }]);
  assert.deepEqual(withReaction([{ emoji: "tada", by: [me] }], "🎉", false, "Me"), []);
});

/** Linear, answering each request in turn, with what it was asked. */
function fake(...answers: unknown[]) {
  const asked: { query: string; variables: unknown }[] = [];
  const request = (async (_url: string, init: { body: string }) => {
    asked.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ data: answers.shift() }));
  }) as unknown as typeof fetch;
  return { asked, client: linear("key", request) };
}

test("reacting asks Linear once, with the emoji as picked", async () => {
  const { asked, client } = fake({ reactionCreate: { success: true } });
  await client.react("c1", "🎉", true);
  assert.deepEqual(
    asked.map((request) => request.variables),
    [{ input: { commentId: "c1", emoji: "🎉" } }],
  );
});

test("taking a reaction back deletes the account's own, never someone else's", async () => {
  const { asked, client } = fake(
    {
      viewer: { id: "me" },
      comment: {
        reactions: [
          { id: "r1", emoji: "+1", user: { id: "ada" } },
          { id: "r2", emoji: "+1", user: { id: "me" } },
          { id: "r3", emoji: "tada", user: { id: "me" } },
          { id: "r4", emoji: "+1", user: null },
        ],
      },
    },
    { reactionDelete: { success: true } },
  );
  await client.react("c1", "👍", false);
  assert.deepEqual(
    asked.map((request) => request.variables),
    [{ id: "c1" }, { id: "r2" }],
  );
});
