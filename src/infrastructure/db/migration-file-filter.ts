export function isMigrationFile(filename: string): boolean {
  return /^\d+.*\.sql$/.test(filename);
}
