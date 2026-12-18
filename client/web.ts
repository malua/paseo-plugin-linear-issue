import { Platform } from "react-native";

// The only module that touches the DOM. Everything here is a no-op off the web: the iOS and
// Android apps have no file picker a plugin can use.

/** A file the user picked, pasted or dropped. */
export interface PickedFile {
  name: string;
  type: string;
  size: number;
  bytes(): Promise<Uint8Array>;
}

/** The parts of the DOM this module uses; the plugin's TypeScript has no DOM types. */
interface DomFile {
  name: string;
  type: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}
interface DomFileList {
  length: number;
  [index: number]: DomFile;
}
interface DomEvent {
  preventDefault(): void;
  clipboardData?: { files?: DomFileList } | null;
  dataTransfer?: { files?: DomFileList; types?: ArrayLike<string>; dropEffect?: string } | null;
}
interface DomElement {
  addEventListener(type: string, listener: (event: DomEvent) => void): void;
  removeEventListener(type: string, listener: (event: DomEvent) => void): void;
}
interface DomInput extends DomElement {
  type: string;
  multiple: boolean;
  files: DomFileList | null;
  style: { display: string };
  click(): void;
  remove(): void;
}
interface DomDocument {
  createElement(tag: "input"): DomInput;
  body: { appendChild(node: DomInput): void };
}

const dom = (): DomDocument | null =>
  Platform.OS === "web" ? ((globalThis as { document?: DomDocument }).document ?? null) : null;

/** True where files can be attached: the desktop app and browsers. */
export const canAttachFiles = (): boolean => dom() !== null;

function wrap(file: DomFile): PickedFile {
  return {
    name: file.name || "file",
    type: file.type || "application/octet-stream",
    size: file.size,
    bytes: async () => new Uint8Array(await file.arrayBuffer()),
  };
}

const list = (files: DomFileList | null | undefined): PickedFile[] =>
  files ? Array.from({ length: files.length }, (_, index) => wrap(files[index])) : [];

/** Opens the system's file dialog. Resolves with nothing when it is cancelled. */
export function pickFiles(): Promise<PickedFile[]> {
  const document = dom();
  if (!document) return Promise.resolve([]);
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.style.display = "none";
    const done = (files: PickedFile[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => done(list(input.files)));
    // Chrome reports a dismissed dialog only as `cancel`
    input.addEventListener("cancel", () => done([]));
    document.body.appendChild(input);
    input.click();
  });
}

/**
 * Hands files pasted into or dropped on `node` to `onFiles`. `node` is what a `TextInput` ref holds:
 * a DOM element on the web. Pasted text is left to the box. Returns the cleanup.
 */
export function listenForFiles(node: unknown, onFiles: (files: PickedFile[]) => void): () => void {
  if (!dom() || !node || typeof (node as DomElement).addEventListener !== "function") return () => {};
  const element = node as DomElement;
  const paste = (event: DomEvent) => {
    const files = list(event.clipboardData?.files);
    if (!files.length) return;
    event.preventDefault();
    onFiles(files);
  };
  const hasFiles = (event: DomEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");
  const over = (event: DomEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  };
  const drop = (event: DomEvent) => {
    const files = list(event.dataTransfer?.files);
    if (!files.length) return;
    event.preventDefault();
    onFiles(files);
  };
  element.addEventListener("paste", paste);
  element.addEventListener("dragover", over);
  element.addEventListener("drop", drop);
  return () => {
    element.removeEventListener("paste", paste);
    element.removeEventListener("dragover", over);
    element.removeEventListener("drop", drop);
  };
}
