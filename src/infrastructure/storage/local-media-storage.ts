import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readdir, rename, rm, stat, unlink } from "node:fs/promises";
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
    return await import("node:fs/promises").then(({ readFile }) => readFile(this.resolveKey(storageKey)));
  }

  async reconcile(referencedKeys: ReadonlySet<string>, gracePeriodMs = 24 * 60 * 60 * 1000, now = Date.now()): Promise<MediaStorageReconciliation> {
    const report: MediaStorageReconciliation = { deletedOrphans: [], deletedTemporaryFiles: [], missingFiles: [], errors: [] };
    await mkdir(this.root, { recursive: true });
    const properties = await readdir(this.root, { withFileTypes: true });
    for (const property of properties) {
      if (!property.isDirectory() || !/^[0-9a-f-]{36}$/i.test(property.name)) continue;
      const propertyDir = resolve(this.root, property.name);
      for (const entry of await readdir(propertyDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const temporaryFile = /^[0-9a-f-]{36}\.(jpg|png|webp)\.[0-9a-f-]{36}\.tmp$/i.test(entry.name);
        const imageFile = /^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(entry.name);
        if (!temporaryFile && !imageFile) continue;
        const key = property.name + "/" + entry.name;
        try {
          const info = await stat(resolve(propertyDir, entry.name));
          if (now - info.mtimeMs < gracePeriodMs) continue;
          await unlink(resolve(propertyDir, entry.name));
          if (temporaryFile) report.deletedTemporaryFiles.push(key);
          else if (!referencedKeys.has(key)) report.deletedOrphans.push(key);
        } catch (error) {
          report.errors.push({ storageKey: key, message: error instanceof Error ? error.message : "unknown_error" });
        }
      }
    }
    for (const key of referencedKeys) {
      try {
        await stat(this.resolveKey(key));
      } catch {
        report.missingFiles.push(key);
      }
    }
    return report;
  }
}
