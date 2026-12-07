"use strict";

globalThis.AssistCache = (() => {
  const keyLimit = 8;
  const version = "assist-features/1";

  function open() {
    return new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) { reject(new Error("IndexedDBを利用できません。")); return; }
      const request = indexedDB.open("ai-workspace-assist", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("features", { keyPath: "key" }).createIndex("storedAt", "storedAt");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function identity(file, hashEnabled, signal) {
    let sha256 = null;
    if (hashEnabled && file && file.size <= 32 * 1024 * 1024 && globalThis.crypto?.subtle) {
      const data = await file.arrayBuffer();
      signal.throwIfAborted();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
      signal.throwIfAborted();
      sha256 = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
    }
    return { version, size: file?.size ?? null, lastModified: file?.lastModified ?? null, sha256 };
  }

  function cacheKey(source, config, range, sampleLimit) {
    if (!source.sha256) return null;
    const { interval, comparison, resolution, region, ocr } = config;
    return JSON.stringify([version, source.sha256, interval, comparison, resolution, region, ocr, range, sampleLimit]);
  }

  async function get(key) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const query = db.transaction("features").objectStore("features").get(key);
        query.onsuccess = () => resolve(query.result?.analysis ?? null);
        query.onerror = () => reject(query.error);
      });
    } finally { db.close(); }
  }

  async function put(key, analysis) {
    const db = await open();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction("features", "readwrite");
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        const store = tx.objectStore("features");
        store.put({ key, storedAt: Date.now(), analysis });
        let seen = 0;
        const cursor = store.index("storedAt").openCursor(null, "prev");
        cursor.onsuccess = () => {
          const row = cursor.result;
          if (!row) return;
          if (++seen > keyLimit) row.delete();
          row.continue();
        };
      });
    } finally { db.close(); }
  }

  async function clear() {
    const db = await open();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction("features", "readwrite");
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        tx.objectStore("features").clear();
      });
    } finally { db.close(); }
  }

  return { version, identity, cacheKey, get, put, clear };
})();
