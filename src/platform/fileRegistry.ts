/** Runtime registry of File objects for the currently selected folder (never persisted). */

const registry = new Map<string, File>();

export function replaceRegistry(entries: Iterable<[string, File]>): void {
  registry.clear();
  for (const [id, file] of entries) registry.set(id, file);
}

export function setRegisteredFile(id: string, file: File): void {
  registry.set(id, file);
}

export function getRegisteredFile(id: string): File | undefined {
  return registry.get(id);
}

export function hasRegisteredFile(id: string): boolean {
  return registry.has(id);
}

export function clearRegistry(): void {
  registry.clear();
}
