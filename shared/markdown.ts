/** Markdown cut at its images, so each image can be drawn on its own at its own size. */
export type Block = { kind: "text"; text: string } | { kind: "image"; alt: string; url: string };

// ![alt](url) and ![alt](url "title"); Linear writes uploads like this
const IMAGE = /!\[([^\]]*)\]\(\s*<?(\S+?)>?(?:\s+"[^"]*")?\s*\)/g;
const FENCE = /^\s*(`{3,}|~{3,})/;

/**
 * Text and images in order. Images inside code blocks stay text, and only https images are drawn:
 * anything else becomes a plain link.
 */
export function splitImages(markdown: string): Block[] {
  const blocks: Block[] = [];
  let text = "";
  const flush = () => {
    if (text.trim()) blocks.push({ kind: "text", text: text.trim() });
    text = "";
  };
  let fence: string | null = null;
  for (const line of markdown.split("\n")) {
    const opener = FENCE.exec(line)?.[1];
    if (fence) {
      text += `${line}\n`;
      if (opener && opener[0] === fence[0] && opener.length >= fence.length) fence = null;
      continue;
    }
    if (opener) {
      fence = opener;
      text += `${line}\n`;
      continue;
    }
    let last = 0;
    for (const match of line.matchAll(IMAGE)) {
      const [whole, alt, url] = match;
      text += line.slice(last, match.index);
      last = match.index + whole.length;
      if (/^https:\/\//i.test(url)) {
        flush();
        blocks.push({ kind: "image", alt, url });
      } else {
        text += `[${alt || "image"}](${url})`;
      }
    }
    text += `${line.slice(last)}\n`;
  }
  flush();
  return blocks;
}
