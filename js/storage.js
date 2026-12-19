// Saves the project to localStorage and the imported media files to IndexedDB,
// so refreshing the page does not lose your work.
const DB = 'clipforge', STORE = 'media';

function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const d = await openDb();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out && out.result);
    t.onerror = () => rej(t.error);
  });
}

export const putMedia = (m) => tx('readwrite', (s) => s.put({
  id: m.id, name: m.name, kind: m.kind, duration: m.duration, width: m.width, height: m.height,
  thumb: m.thumb, peaks: m.peaks, blob: m.blob,
}));
export const allMedia = () => tx('readonly', (s) => s.getAll());
export const delMedia = (id) => tx('readwrite', (s) => s.delete(id));
export const clearMedia = () => tx('readwrite', (s) => s.clear());

export function saveProject(project) {
  try { localStorage.setItem('clipforge.project', JSON.stringify(project)); } catch (e) { /* quota */ }
}
export function loadProject() {
  try { return JSON.parse(localStorage.getItem('clipforge.project')); } catch (e) { return null; }
}
export function clearProject() { localStorage.removeItem('clipforge.project'); }
