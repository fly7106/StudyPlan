/**
 * db.js - IndexedDB 封装，用于存储大文件（图片/视频）
 */

const MediaDB = (() => {
  const DB_NAME = 'studyplan_media';
  const DB_VERSION = 2;
  const STORE_NAME = 'files';

  let db = null;

  function open() {
    return new Promise((resolve, reject) => {
      if (db) {
        resolve(db);
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        db = request.result;
        resolve(db);
      };

      request.onupgradeneeded = (event) => {
        const database = event.target.result;
        const oldVersion = event.oldVersion;
        if (oldVersion < 1) {
          // 全新安装
          const store = database.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('type', 'type', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
          store.createIndex('journalId', 'journalId', { unique: false });
        } else if (oldVersion < 2) {
          // 从 v1 升级：补建 journalId 索引，旧记录补默认值
          const transaction = event.target.transaction;
          const store = transaction.objectStore(STORE_NAME);
          store.createIndex('journalId', 'journalId', { unique: false });
          const cursorReq = store.openCursor();
          cursorReq.onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) {
              const record = cursor.value;
              if (record.journalId === undefined) {
                record.journalId = null;
                cursor.update(record);
              }
              cursor.continue();
            }
          };
        }
      };
    });
  }

  async function add(file) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction([STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.add(file);
      request.onsuccess = () => resolve(file);
      request.onerror = () => reject(request.error);
    });
  }

  async function get(id) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction([STORE_NAME], 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function remove(id) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction([STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async function getByJournalId(journalId) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction([STORE_NAME], 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const index = store.index('journalId');
      const request = index.getAll(journalId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function addFile(file, journalId) {
    const id = generateId('media');
    const record = {
      id,
      journalId,
      type: file.type.startsWith('image/') ? 'image' : 'video',
      name: file.name,
      mimeType: file.type,
      size: file.size,
      blob: file,
      createdAt: new Date().toISOString(),
    };
    await add(record);
    return id;
  }

  async function getFileUrl(id) {
    const record = await get(id);
    if (!record) return null;
    return URL.createObjectURL(record.blob);
  }

  async function removeByJournalId(journalId) {
    const files = await getByJournalId(journalId);
    for (const file of files) {
      await remove(file.id);
    }
  }

  function revokeFileUrl(url) {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }

  return {
    open, add, get, remove, getByJournalId, addFile, getFileUrl, revokeFileUrl, removeByJournalId,
  };
})();
