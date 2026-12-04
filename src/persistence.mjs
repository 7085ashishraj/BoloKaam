import { applyTurn, emptyWorkshop } from '../shared/workshop.mjs';
import { restoreBackup } from '../shared/backup.mjs';
import { applyProfile } from '../shared/profile.mjs';

const KEY = 'workshop';
async function openDatabase(name='bolokaam-workshop-v1') {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Local storage is unavailable. Use the Docker app, or enable browser storage.'));
  });
}
export class BrowserStore {
  constructor(practice=false) { this.kind = practice?'practice':'browser'; this.practice=practice;this.db = null; }
  async database(){return this.db??=await openDatabase(this.practice?'bolokaam-practice-v2':'bolokaam-workshop-v1');}
  initial(){return {...emptyWorkshop(),practice:this.practice};}
  async read() {
    await this.database();
    return new Promise((resolve, reject) => {
      const request = this.db.transaction('state', 'readonly').objectStore('state').get(KEY);
      request.onsuccess = () => resolve(request.result ?? this.initial());
      request.onerror = () => reject(new Error('Could not load this browser’s workshop.'));
    });
  }
  async turn(request) {
    return this.mutate(request,current=>applyTurn(current,request));
  }
  async restore(backup,request){return this.mutate(request,current=>restoreBackup(current,backup,request));}
  async profile(profile,request){return this.mutate(request,current=>applyProfile(current,profile,request));}
  async resetPractice(){
    if(!this.practice) throw new Error('Only the fictional practice workshop can be reset.');
    await this.database();
    return new Promise((resolve,reject)=>{
      const transaction=this.db.transaction('state','readwrite');
      transaction.objectStore('state').delete(KEY);
      transaction.oncomplete=()=>resolve(this.initial());
      transaction.onerror=()=>reject(new Error('Practice reset failed.'));
    });
  }
  async mutate(request,update){
    await this.database();
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction('state', 'readwrite');
      const store = transaction.objectStore('state');
      const lookup = store.get(KEY);
      let outcome;
      lookup.onsuccess = () => {
        const current = lookup.result ?? this.initial();
        if (current.revision !== request.expectedRevision && !current.requests.some(r => r.id === request.requestId)) {
          reject(Object.assign(new Error('This card changed in another tab. Review the latest details.'), { state: current }));
          transaction.abort(); return;
        }
        try {outcome=update(current);store.put(outcome.state,KEY);}
        catch(error){reject(error);transaction.abort();}
      };
      transaction.oncomplete = () => resolve(outcome);
      transaction.onerror = () => reject(new Error('The job could not be saved. Your input is kept.'));
      transaction.onabort = () => reject(new Error('The save was cancelled; no changes were committed.'));
    });
  }
}
export class ApiStore {
  constructor(kind) { this.kind = kind; }
  async read() {
    const response = await fetch('/api/state', { cache: 'no-store', credentials: 'same-origin' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'Workshop storage is unavailable.');
    return data.state;
  }
  async turn(request) {
    return this.post('/api/turn',request);
  }
  async restore(backup,request){return this.post('/api/restore',{...request,backup});}
  async profile(profile,request){return this.post('/api/profile',{...request,profile});}
  async post(path,request){
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(path, { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw Object.assign(new Error(data.error ?? 'Could not save the job.'), { state: data.state });
      return data;
    } finally { clearTimeout(timer); }
  }
}
export async function chooseStore() {
  if(new URLSearchParams(window.location.search).get('practice')==='1') return new BrowserStore(true);
  let response;
  try { response = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(4000) }); }
  catch { throw new Error('The workshop server is unreachable. Reconnect and retry; existing records have not been replaced.'); }
  if (response.headers.get('content-type')?.includes('application/json')) {
    const health = await response.json();
    if (health.app === 'BoloKaam') {
      if(!response.ok||!health.ready)throw new Error('Workshop storage is not ready. Your records have not been replaced. Wait a moment and reconnect.');
      return new ApiStore(health.storage);
    }
  }
  // The static hosted edition has no API. It uses the same engine and browser-local storage.
  return new BrowserStore();
}
