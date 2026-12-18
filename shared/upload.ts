/** A file to store in Linear, as the client describes it. */
export interface UploadMeta {
  filename: string;
  contentType: string;
}

/** Linear's limit for a file is higher; a larger one is slow to send through the daemon. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/**
 * Puts the file's name and type in front of its bytes, because an RPC carries binary only as its
 * whole input: 4 bytes of length, that many bytes of JSON, then the file.
 */
export function frame(meta: UploadMeta, bytes: Uint8Array): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify(meta));
  const out = new Uint8Array(4 + head.length + bytes.length);
  new DataView(out.buffer).setUint32(0, head.length);
  out.set(head, 4);
  out.set(bytes, 4 + head.length);
  return out;
}

export function unframe(data: Uint8Array): { meta: UploadMeta; bytes: Uint8Array } {
  if (data.length < 4) throw new Error("The upload is empty");
  const length = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0);
  if (4 + length > data.length) throw new Error("The upload is cut off");
  const meta = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + length))) as Partial<UploadMeta>;
  if (typeof meta.filename !== "string" || !meta.filename || typeof meta.contentType !== "string")
    throw new Error("The upload has no file name");
  return {
    meta: { filename: meta.filename, contentType: meta.contentType || "application/octet-stream" },
    bytes: data.subarray(4 + length),
  };
}

/** The markdown that shows the file in a comment: images inline, other files as a link. */
export function fileMarkdown(meta: UploadMeta, url: string): string {
  const name = meta.filename.replace(/[[\]]/g, "");
  return meta.contentType.startsWith("image/") ? `![${name}](${url})` : `[${name}](${url})`;
}
