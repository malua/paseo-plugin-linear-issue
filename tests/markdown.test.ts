import assert from "node:assert/strict";
import { test } from "node:test";
import { splitImages } from "../shared/markdown";

test("cuts text at https images", () => {
  assert.deepEqual(splitImages("Before\n\n![shot](https://uploads.linear.app/a.png)\n\nAfter"), [
    { kind: "text", text: "Before" },
    { kind: "image", alt: "shot", url: "https://uploads.linear.app/a.png" },
    { kind: "text", text: "After" },
  ]);
});

test("an inline image splits its paragraph", () => {
  assert.deepEqual(splitImages('See ![x](https://e.com/x.png "title") here'), [
    { kind: "text", text: "See" },
    { kind: "image", alt: "x", url: "https://e.com/x.png" },
    { kind: "text", text: "here" },
  ]);
});

test("leaves code blocks and non-https images as text", () => {
  const code = "```\n![x](https://e.com/x.png)\n```";
  assert.deepEqual(splitImages(code), [{ kind: "text", text: code }]);
  assert.deepEqual(splitImages("![x](http://e.com/x.png)"), [
    { kind: "text", text: "[x](http://e.com/x.png)" },
  ]);
});
