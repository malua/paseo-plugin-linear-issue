import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";

const directory = () =>
  join(process.env.PASEO_HOME ?? join(homedir(), ".paseo"), "plugin-data", "linear-issue");

/** A JSON file in the plugin's data directory, readable only by the daemon's user. */
export function jsonFile<T>(name: string, empty: () => T) {
  const path = () => join(directory(), name);

  async function read(): Promise<T> {
    try {
      return JSON.parse(await readFile(path(), "utf8")) as T;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty();
      throw error;
    }
  }

  async function write(value: T): Promise<void> {
    await mkdir(directory(), { recursive: true, mode: 0o700 });
    await chmod(directory(), 0o700);
    const temporary = `${path()}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify(value, null, 2), { mode: 0o600 });
    await rename(temporary, path());
  }

  // one change at a time, or two would each write what they read and drop the other's
  let queue: Promise<unknown> = Promise.resolve();
  function change<R>(edit: (value: T) => { value: T; result: R }): Promise<R> {
    const next = queue.then(async () => {
      const { value, result } = edit(await read());
      await write(value);
      return result;
    });
    queue = next.catch(() => {});
    return next;
  }

  return { read, change };
}
