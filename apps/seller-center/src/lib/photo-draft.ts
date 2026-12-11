/**
 * Photos of an unfinished product kept on this device (owner, 2026-12-11: a seller never loses
 * the photos chosen): stored in the browser's IndexedDB next to the text draft, read back when
 * the form opens again or after a refused save. Nothing leaves the device.
 */
const DB = 'atlas-product-drafts';
const STORE = 'photos';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

/** Keeps the chosen photos (null: an empty slot). Storage refused: silently nothing. */
export async function savePhotoDraft(key: string, files: readonly (File | null)[]) {
  try {
    await run('readwrite', (store) => store.put([...files], key));
  } catch {
    // Private window or storage refused: the form still works, without kept photos.
  }
}

/** The photos kept for this form, if any. */
export async function loadPhotoDraft(key: string): Promise<(File | null)[]> {
  try {
    const value = await run<unknown>('readonly', (store) => store.get(key));
    return Array.isArray(value) ? value.map((file) => (file instanceof File ? file : null)) : [];
  } catch {
    return [];
  }
}

export async function clearPhotoDraft(key: string) {
  try {
    await run('readwrite', (store) => store.delete(key));
  } catch {
    // Nothing stored.
  }
}

/** Puts a kept photo back into a file field (supported by current browsers). */
export function putFile(input: HTMLInputElement | null, file: File | null) {
  if (!input) return;
  try {
    const transfer = new DataTransfer();
    if (file) transfer.items.add(file);
    input.files = transfer.files;
  } catch {
    // Older browser: the seller picks the photo again.
  }
}
