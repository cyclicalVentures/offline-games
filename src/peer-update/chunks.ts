// Commit the bytes and their next offset in one transaction. Chunk sizes can change when switching links.
export class ChunkStore {
  private constructor(private db: IDBDatabase) {}
  static open(scope: string): Promise<ChunkStore> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('last-light-peer:' + scope, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('chunks', { keyPath: ['file', 'offset'] });
        req.result.createObjectStore('ends');
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(new ChunkStore(req.result));
    });
  }
  async offset(file: string): Promise<number> {
    const tx = this.db.transaction('ends'),
      req = tx.objectStore('ends').get(file);
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result ?? 0);
      req.onerror = () => reject(req.error);
    });
  }
  append(file: string, offset: number, bytes: Uint8Array): Promise<void> {
    const tx = this.db.transaction(['chunks', 'ends'], 'readwrite'),
      ends = tx.objectStore('ends'),
      req = ends.get(file);
    req.onsuccess = () => {
      // A second tab may have durably recorded this offset already.
      if ((req.result ?? 0) !== offset) return;
      tx.objectStore('chunks').put({ file, offset, bytes });
      ends.put(offset + bytes.length, file);
    };
    return this.commit(tx);
  }
  async bytes(file: string, size: number): Promise<Uint8Array> {
    const bytes = new Uint8Array(size),
      tx = this.db.transaction('chunks'),
      req = tx.objectStore('chunks').openCursor(this.range(file));
    let at = 0;
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return;
      const row = c.value;
      if (row.offset !== at || at + row.bytes.length > size) {
        tx.abort();
        return;
      }
      bytes.set(row.bytes, at);
      at += row.bytes.length;
      c.continue();
    };
    await this.commit(tx);
    if (at !== size) throw new Error('A saved chunk is missing.');
    return bytes;
  }
  remove(file: string) {
    const tx = this.db.transaction(['chunks', 'ends'], 'readwrite');
    tx.objectStore('chunks').delete(this.range(file));
    tx.objectStore('ends').delete(file);
    return this.commit(tx);
  }
  finishRelease(id: string) {
    const prefix = id + '/',
      end = prefix + '\uffff';
    const tx = this.db.transaction(['chunks', 'ends'], 'readwrite');
    tx.objectStore('chunks').delete(IDBKeyRange.bound([prefix, 0], [end, Number.MAX_SAFE_INTEGER]));
    tx.objectStore('ends').delete(IDBKeyRange.bound(prefix, end));
    return this.commit(tx);
  }
  private range(file: string) {
    return IDBKeyRange.bound([file, 0], [file, Number.MAX_SAFE_INTEGER]);
  }
  private commit(tx: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Could not save update chunk.'));
    });
  }
  close() {
    this.db.close();
  }
}
