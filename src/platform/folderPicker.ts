/**
 * Folder / file pickers built on classic <input type="file"> elements.
 *
 * - `pickFolder` uses the `webkitdirectory` attribute, which Safari on macOS
 *   (11.1+) and Safari on iOS (18.4+, Files app incl. iCloud Drive) support.
 *   It is the primary source on the Safari/iOS-first build.
 * - `pickIndividualFiles` is the fallback for older iOS versions where folder
 *   selection is unavailable.
 *
 * Both return [] when the user cancels. A secure-context / File System Access
 * API adapter (Chromium) can be added behind the same call sites later.
 */
function pickWithInput(attributes: { directory: boolean }): Promise<File[]> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve([]);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (attributes.directory) {
      input.setAttribute('webkitdirectory', '');
      input.setAttribute('directory', '');
    }
    // The input must be reachable for iOS Safari to accept programmatic clicks.
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '0';
    input.style.opacity = '0';
    input.setAttribute('aria-hidden', 'true');
    input.tabIndex = -1;
    document.body.appendChild(input);

    let settled = false;
    const finish = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => finish([]));
    input.click();
  });
}

export function pickFolderFiles(): Promise<File[]> {
  return pickWithInput({ directory: true });
}

export function pickIndividualFiles(): Promise<File[]> {
  return pickWithInput({ directory: false });
}
