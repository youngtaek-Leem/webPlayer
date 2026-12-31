const rawVersion: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.0.0';

/** Semantic version from package.json, injected at build time. */
export const APP_VERSION = rawVersion;

/** "1.0.0" -> "1.0"; unexpected formats are shown as-is. */
export function shortVersion(version: string): string {
  const match = /^(\d+\.\d+)/.exec(version);
  return match ? match[1] : version;
}

/** User-facing label, e.g. "버전 1.0". */
export const APP_VERSION_LABEL = `버전 ${shortVersion(APP_VERSION)}`;
