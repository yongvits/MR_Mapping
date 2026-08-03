export const DB = {
  db: null as IDBDatabase | null,
  async init(): Promise<IDBDatabase> {
    if (this.db) return this.db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('MRMappingDB_V48', 1);
      req.onupgradeneeded = (e) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains('saves')) {
          db.createObjectStore('saves');
        }
      };
      req.onsuccess = (e) => {
        this.db = (e.target as IDBOpenDBRequest).result;
        resolve(this.db);
      };
      req.onerror = reject;
    });
  },
  async save(stateData: string, fileData: Record<string, Blob | undefined>): Promise<void> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const req = store.put({ data: stateData, files: fileData }, 'autosave');
      req.onsuccess = () => resolve();
      req.onerror = reject;
    });
  },
  async load(): Promise<{ data: string; files?: Record<string, Blob> } | null> {
    const db = await this.init();
    return new Promise((resolve) => {
      const tx = db.transaction('saves', 'readonly');
      const store = tx.objectStore('saves');
      const req = store.get('autosave');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  },
  async clear(): Promise<void> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = reject;
    });
  },
};

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}
