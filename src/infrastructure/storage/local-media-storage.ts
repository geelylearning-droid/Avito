import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, readdir, rename, rm, stat, unlink } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

export interface MediaStorageReconciliation {
  deletedOrphans: string[];
  deletedTemporaryFiles: string[];
  missingFiles: string[];
  errors: Array<{ storageKey: string; message: string }>;
}

/**
 * Durable local media storage. Files are staged and atomically renamed before
 * the caller commits their database row. A crash in that gap can only create
 * an orphan, which reconcile() can safely remove after a grace period.
 */
export class LocalMediaStorage {
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  private resolveKey(storageKey: string): string {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(storageKey)) {
      throw new Error("Invalid media storage key");
    }
    const target = resolve(this.root, storageKey);
    const rel = relative(this.root, target);
    if (!rel || rel.startsWith(".." + sep) || rel === ".." || isAbsolute(rel)) {
      throw new Error("Media storage key escapes storage root");
    }
    return target;
  }

  async write(storageKey: string, bytes: Uint8Array): Promise<void> {
    const target = this.resolveKey(storageKey);
    await mkdir(dirname(target), { recursive: true });
    const directoryInfo = await lstat(dirname(target));
    if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink()) throw new Error("Media directory must be a real directory");
    const temporary = target + "." + randomUUID() + ".tmp";
    let handle: Awaited<ReturnType<typeof open>> | undefined;
    try {
      handle = await open(temporary, "wx", 0o600);
      await handle.writeFile(bytes);
      await handle.sync();
      await handle.close();
      handle = undefined;
      await rename(temporary, target);
      const directoryHandle = await open(dirname(target), "r");
      try { await directoryHandle.sync(); } finally { await directoryHandle.close(); }
    } catch (error) {
      await handle?.close().catch(() => undefined);
      await rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  async remove(storageKey: string): Promise<void> {
    await unlink(this.resolveKey(storageKey));
  }

  async read(storageKey: string): Promise<Buffer> {
    return await readFile(this.resolveKey(storageKey));
  }

  private resolveReconciliationKey(storageKey: string): string {
    const valid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(storageKey)
      || /^passports\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(docx|pdf)$/i.test(storageKey)
      || /^competitors\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(storageKey);
    if (!valid) throw new Error("Invalid media storage key");
    const target = resolve(this.root, storageKey);
    const rel = relative(this.root, target);
    if (!rel || rel.startsWith(".." + sep) || rel === ".." || isAbsolute(rel)) {
      throw new Error("Media storage key escapes storage root");
    }
    return target;
  }

  async reconcile(referencedKeys: ReadonlySet<string>, gracePeriodMs = 24 * 60 * 60 * 1000, now = Date.now()): Promise<MediaStorageReconciliation> {
    const report: MediaStorageReconciliation = { deletedOrphans: [], deletedTemporaryFiles: [], missingFiles: [], errors: [] };
    await mkdir(this.root, { recursive: true });
    const candidates: Array<{ key: string; path: string; temporary: boolean }> = [];
    const rootEntries = await readdir(this.root, { withFileTypes: true });

    for (const entry of rootEntries) {
      if (!entry.isDirectory()) continue;
      if (/^[0-9a-f-]{36}$/i.test(entry.name)) {
        const directory = resolve(this.root, entry.name);
        for (const file of await readdir(directory, { withFileTypes: true })) {
          if (!file.isFile()) continue;
          const temporary = /^[0-9a-f-]{36}\.(jpg|png|webp)\.[0-9a-f-]{36}\.tmp$/i.test(file.name);
          const image = /^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(file.name);
          if (temporary || image) candidates.push({ key: entry.name + "/" + file.name, path: resolve(directory, file.name), temporary });
        }
      } else if (entry.name === "passports") {
        const directory = resolve(this.root, entry.name);
        for (const file of await readdir(directory, { withFileTypes: true })) {
          if (!file.isFile()) continue;
          if (/^[0-9a-f-]{36}\.(docx|pdf)$/i.test(file.name)) {
            candidates.push({ key: "passports/" + file.name, path: resolve(directory, file.name), temporary: false });
          }
        }
      } else if (entry.name === "competitors") {
        const competitorsDirectory = resolve(this.root, entry.name);
        for (const listing of await readdir(competitorsDirectory, { withFileTypes: true })) {
          if (!listing.isDirectory() || !/^[0-9a-f-]{36}$/i.test(listing.name)) continue;
          const listingDirectory = resolve(competitorsDirectory, listing.name);
          for (const batch of await readdir(listingDirectory, { withFileTypes: true })) {
            if (!batch.isDirectory() || !/^[0-9a-f-]{36}$/i.test(batch.name)) continue;
            const batchDirectory = resolve(listingDirectory, batch.name);
            for (const file of await readdir(batchDirectory, { withFileTypes: true })) {
              if (!file.isFile() || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(file.name)) continue;
              candidates.push({
                key: "competitors/" + listing.name + "/" + batch.name + "/" + file.name,
                path: resolve(batchDirectory, file.name),
                temporary: false,
              });
            }
          }
        }
      }
    }

    for (const candidate of candidates) {
      try {
        if (!candidate.temporary && referencedKeys.has(candidate.key)) continue;
        const info = await lstat(candidate.path);
        if (!info.isFile() || info.isSymbolicLink()) continue;
        if (now - info.mtimeMs < gracePeriodMs) continue;
        await unlink(candidate.path);
        if (candidate.temporary) report.deletedTemporaryFiles.push(candidate.key);
        else report.deletedOrphans.push(candidate.key);
      } catch (error) {
        report.errors.push({ storageKey: candidate.key, message: error instanceof Error ? error.message : "unknown_error" });
      }
    }

    for (const key of referencedKeys) {
      try {
        const path = this.resolveReconciliationKey(key);
        const info = await lstat(path);
        if (!info.isFile() || info.isSymbolicLink()) report.missingFiles.push(key);
      } catch (error) {
        if (error instanceof Error && error.message === "Invalid media storage key") {
          report.errors.push({ storageKey: key, message: error.message });
        } else {
          report.missingFiles.push(key);
        }
      }
    }
    return report;
  }
}
