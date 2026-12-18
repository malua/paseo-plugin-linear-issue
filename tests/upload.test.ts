import assert from "node:assert/strict";
import { test } from "node:test";
import { fileMarkdown, frame, unframe } from "../shared/upload";

test("a framed file comes back with its name, type and bytes", () => {
  const bytes = new Uint8Array([0, 1, 2, 250, 255]);
  const meta = { filename: "Bildschirmfoto ä.png", contentType: "image/png" };
  const out = unframe(frame(meta, bytes));
  assert.deepEqual(out.meta, meta);
  assert.deepEqual([...out.bytes], [...bytes]);
});

test("an offset view, like a Node Buffer, unframes too", () => {
  const framed = frame({ filename: "a.txt", contentType: "text/plain" }, new Uint8Array([7, 8]));
  const padded = new Uint8Array(framed.length + 3);
  padded.set(framed, 3);
  const out = unframe(padded.subarray(3));
  assert.equal(out.meta.filename, "a.txt");
  assert.deepEqual([...out.bytes], [7, 8]);
});

test("broken frames are refused", () => {
  assert.throws(() => unframe(new Uint8Array([0, 0])));
  assert.throws(() => unframe(new Uint8Array([0, 0, 0, 99, 1])));
  const noName = frame({ filename: "", contentType: "text/plain" }, new Uint8Array([1]));
  assert.throws(() => unframe(noName));
});

test("images show inline, other files as links", () => {
  assert.equal(fileMarkdown({ filename: "shot.png", contentType: "image/png" }, "u"), "![shot.png](u)");
  assert.equal(fileMarkdown({ filename: "log [1].txt", contentType: "text/plain" }, "u"), "[log 1.txt](u)");
});
