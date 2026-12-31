// oxlint-disable-next-line effecttsgo/node-builtin-import -- FileSystem has no free-space API.
import * as NodeFS from "node:fs";

import * as Predicate from "effect/Predicate";

export const SQLITE_FULL = 13;
const SQLITE_IOERR = 10;
// SQLite needs a few pages and a 32 KiB WAL index to open a database.
const MIN_FREE_BYTES = 1024 * 1024;

const isNearlyFull = (directory: string): boolean => {
  try {
    const disk = NodeFS.statfsSync(directory);
    return disk.blocks > 0 && disk.bsize > 0 && disk.bavail * disk.bsize < MIN_FREE_BYTES;
  } catch {
    return false;
  }
};

/** Whether `error` or one of its causes came from the disk that holds `directory` being full. */
export const isDiskFullError = (error: unknown, directory: string): boolean => {
  const seen = new Set<unknown>();
  let cause = error;
  while (Predicate.isObject(cause) && !seen.has(cause)) {
    seen.add(cause);
    if ("code" in cause && cause.code === "ENOSPC") return true;
    if ("errcode" in cause && typeof cause.errcode === "number") {
      // node:sqlite reports extended codes whose low byte is the primary code.
      const code = cause.errcode & 0xff;
      // Windows reports a full disk as an I/O error, which a failing disk causes too.
      if (code === SQLITE_FULL || (code === SQLITE_IOERR && isNearlyFull(directory))) return true;
    }
    cause = "cause" in cause ? cause.cause : undefined;
  }
  return false;
};
