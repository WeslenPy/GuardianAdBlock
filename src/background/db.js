// Textos das listas e motor compilado são grandes demais para storage.local.
let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('guardian', 2);
    req.onupgradeneeded = () => {
      for (const name of ['lists', 'engine', 'history']) {
        if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      opening = undefined;
      reject(req.error);
    };
  });
  return opening;
}

async function run(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const get = (store, key) => run(store, 'readonly', (s) => s.get(key));
export const put = (store, key, value) => run(store, 'readwrite', (s) => s.put(value, key));
export const getFrom = (store, key) => run(store, 'readonly', (s) => s.getAll(IDBKeyRange.lowerBound(key)));
export const delBefore = (store, key) => run(store, 'readwrite', (s) => s.delete(IDBKeyRange.upperBound(key, true)));
export const clear = (store) => run(store, 'readwrite', (s) => s.clear());
export const del = (store, key) => run(store, 'readwrite', (s) => s.delete(key));
