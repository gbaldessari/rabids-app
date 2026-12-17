import { inApp } from "../../commons/command";
import { readBytes, removeFile, writeBytes } from "../store/store";

const DB = "rabids";
const STORE = "board-images";

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function write(run: (store: IDBObjectStore) => void) {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        run(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

function idbPut(id: string, blob: Blob) {
  return write((store) => store.put(blob, id));
}

function idbDelete(id: string) {
  return write((store) => store.delete(id));
}

function idbGet(id: string) {
  return openDb().then(
    (db) =>
      new Promise<Blob | null>((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const request = tx.objectStore(STORE).get(id);
        request.onsuccess = () => resolve((request.result as Blob | undefined) ?? null);
        request.onerror = () => reject(request.error);
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

function idbIds() {
  return openDb().then(
    (db) =>
      new Promise<string[]>((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const request = tx.objectStore(STORE).getAllKeys();
        request.onsuccess = () => resolve((request.result as IDBValidKey[]).filter((key) => typeof key === "string"));
        request.onerror = () => reject(request.error);
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

function bytesToB64(bytes: Uint8Array) {
  let bin = "";
  for (let index = 0; index < bytes.length; index += 8192) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(index, index + 8192)));
  }
  return btoa(bin);
}

function b64ToBlob(b64: string) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let index = 0; index < bin.length; index += 1) bytes[index] = bin.charCodeAt(index);
  return new Blob([bytes]);
}

async function putFile(id: string, blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  await writeBytes(`images/${id}`, bytesToB64(bytes));
}

export function putBoardImage(id: string, blob: Blob) {
  if (!inApp()) return idbPut(id, blob);
  return putFile(id, blob);
}

export function deleteBoardImage(id: string) {
  const file = inApp() ? removeFile(`images/${id}`).catch(() => {}) : Promise.resolve();
  return file.then(() => idbDelete(id).catch(() => {}));
}

export async function getBoardImage(id: string) {
  if (inApp()) {
    const b64 = await readBytes(`images/${id}`).catch(() => null);
    if (b64) return b64ToBlob(b64);
  }
  const blob = await idbGet(id).catch(() => null);
  if (blob && inApp()) {
    await putFile(id, blob).catch(() => {});
    await idbDelete(id).catch(() => {});
  }
  return blob;
}

// One pass so a drawing saved before the files existed is not left only in the webview.
export async function migrateBoardImages() {
  if (!inApp()) return;
  const ids = await idbIds().catch(() => []);
  for (const id of ids) {
    const found = await readBytes(`images/${id}`).catch(() => null);
    if (found) {
      await idbDelete(id).catch(() => {});
      continue;
    }
    const blob = await idbGet(id).catch(() => null);
    if (!blob) continue;
    await putFile(id, blob).catch(() => {});
    await idbDelete(id).catch(() => {});
  }
}
