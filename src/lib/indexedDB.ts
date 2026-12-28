export interface SavedRecord {
  data: string;
  files?: Record<string, Blob>;
}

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
      req.onerror = () => reject(req.error);
    });
  },
  async save(stateData: string, fileData: Record<string, Blob | undefined>): Promise<void> {
    const cleanFiles: Record<string, Blob> = {};
    Object.entries(fileData).forEach(([k, v]) => {
      if (v instanceof Blob) cleanFiles[k] = v;
    });
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const req = store.put({ data: stateData, files: cleanFiles }, 'autosave');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },
  async load(): Promise<SavedRecord | null> {
    const db = await this.init();
    return new Promise((resolve) => {
      const tx = db.transaction('saves', 'readonly');
      const store = tx.objectStore('saves');
      const req = store.get('autosave');
      req.onsuccess = () => resolve((req.result as SavedRecord) || null);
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
      req.onerror = () => reject(req.error);
    });
  },
};

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
  });
}

export function base64ToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(parts[1] || '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}
