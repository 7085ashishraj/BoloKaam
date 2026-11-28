import { applyTurn, emptyWorkshop } from '../shared/workshop.mjs';

const KEY = 'workshop';
async function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('bolokaam-workshop-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Local storage is unavailable. Use the Docker app, or enable browser storage.'));
  });
}
class BrowserStore {
  constructor() { this.kind = 'browser'; this.db = null; }
  async read() {
    this.db ??= await openDatabase();
    return new Promise((resolve, reject) => {
      const request = this.db.transaction('state', 'readonly').objectStore('state').get(KEY);
      request.onsuccess = () => resolve(request.result ?? emptyWorkshop());
      request.onerror = () => reject(new Error('Could not load this browser’s workshop.'));
    });
  }
  async turn(request) {
    this.db ??= await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction('state', 'readwrite');
      const store = transaction.objectStore('state');
      const lookup = store.get(KEY);
      let outcome;
      lookup.onsuccess = () => {
        const current = lookup.result ?? emptyWorkshop();
        if (current.revision !== request.expectedRevision && !current.requests.some(r => r.id === request.requestId)) {
          reject(Object.assign(new Error('This card changed in another tab. Review the latest details.'), { state: current }));
          transaction.abort(); return;
        }
        outcome = applyTurn(current, request);
        store.put(outcome.state, KEY);
      };
      transaction.oncomplete = () => resolve(outcome);
      transaction.onerror = () => reject(new Error('The job could not be saved. Your input is kept.'));
      transaction.onabort = () => reject(new Error('The save was cancelled; no changes were committed.'));
    });
  }
}
class ApiStore {
  constructor(kind) { this.kind = kind; }
  async read() {
    const response = await fetch('/api/state', { cache: 'no-store', credentials: 'same-origin' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'Workshop storage is unavailable.');
    return data.state;
  }
  async turn(request) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/api/turn', { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw Object.assign(new Error(data.error ?? 'Could not save the job.'), { state: data.state });
      return data;
    } finally { clearTimeout(timer); }
  }
}
export async function chooseStore() {
  let response;
  try { response = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(4000) }); }
  catch { throw new Error('The workshop server is unreachable. Reconnect and retry; existing records have not been replaced.'); }
  if (response.headers.get('content-type')?.includes('application/json')) {
    const health = await response.json();
    if (health.app === 'BoloKaam') return new ApiStore(health.storage);
  }
  // The static hosted edition has no API. It uses the same engine and browser-local storage.
  return new BrowserStore();
}
