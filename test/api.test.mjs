import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server/app.mjs';
import { MemoryStore } from '../server/store.mjs';
import {createBackup} from '../shared/backup.mjs';

const CREATE = 'Create a mixer repair for Seema. Motor is not running. Parts 1200, labour 200, advance 300, pickup 30 November 2026.';
async function fixture(t, store = new MemoryStore()) {
  const app = createApp(store, { now: () => '2026-11-28T10:00:00+05:30', rateLimit: false });
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function request(path, body, headers = {}) {
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { ...(body ? {'Content-Type':'application/json'} : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    return { status: response.status, data: await response.json(), cookie };
  }
  return { request, store, base };
}
function payload(state, text, id = crypto.randomUUID()) { return { text, requestId: id, expectedRevision: state.revision, draftId: state.draft?.id, draftVersion: state.draft?.version }; }

test('the HTTP app boots with no API keys and exposes its real health status', async t => {
  const { request } = await fixture(t);
  const response = await request('/api/health');
  assert.equal(response.status, 200); assert.equal(response.data.app, 'BoloKaam'); assert.equal(response.data.apiKeysRequired, false);
});
test('the HTTP create-confirm-query path stores and retrieves a real record', async t => {
  const { request } = await fixture(t);
  let { data } = await request('/api/state');
  data = (await request('/api/turn', payload(data.state, CREATE))).data;
  assert.equal(data.state.jobs.length, 0);
  data = (await request('/api/turn', payload(data.state, 'confirm this card'))).data;
  assert.equal(data.state.jobs[0].id, 'BK-1001');
  data = (await request('/api/turn', payload(data.state, 'Find job BK-1001'))).data;
  assert.deepEqual(data.result.view, ['BK-1001']);
});
test('stale client revisions are rejected without overwriting the latest card', async t => {
  const { request } = await fixture(t);
  const original = (await request('/api/state')).data.state;
  const created = await request('/api/turn', payload(original, CREATE));
  const stale = await request('/api/turn', payload(original, 'confirm this card'));
  assert.equal(stale.status, 409); assert.equal(stale.data.state.jobs.length, 0);
  assert.equal(stale.data.state.draft.id, created.data.state.draft.id);
});
test('a repeated commit request returns the same receipt despite an old expected revision', async t => {
  const { request } = await fixture(t);
  const state = (await request('/api/state')).data.state;
  const staged = (await request('/api/turn', payload(state, CREATE))).data.state;
  const body = payload(staged, 'confirm this card', 'duplicate-confirm-request');
  const first = await request('/api/turn', body);
  const again = await request('/api/turn', body);
  assert.equal(first.status, 200); assert.equal(again.status, 200);
  assert.equal(again.data.state.jobs.length, 1); assert.equal(again.data.result.replayed, true);
  assert.equal(again.data.result.committedJobId, first.data.result.committedJobId);
});
test('separate browser sessions cannot read each other’s workshop records', async t => {
  const first = await fixture(t);
  const state = (await first.request('/api/state')).data.state;
  const staged = (await first.request('/api/turn', payload(state, CREATE))).data.state;
  await first.request('/api/turn', payload(staged, 'confirm this card'));
  const independent = await fetch(first.base + '/api/state');
  const data = await independent.json();
  assert.equal(data.state.jobs.length, 0);
});
test('cross-origin mutation attempts are rejected', async t => {
  const { request } = await fixture(t);
  const state = (await request('/api/state')).data.state;
  const response = await request('/api/turn', payload(state, CREATE), { Origin: 'https://unrelated.example' });
  assert.equal(response.status, 403);
});
test('a storage failure is never announced as a saved job', async t => {
  const store = new MemoryStore(); store.transaction = async () => { throw new Error('Injected disk failure'); };
  const { request } = await fixture(t, store);
  const state = (await request('/api/state')).data.state;
  const response = await request('/api/turn', payload(state, CREATE));
  assert.equal(response.status, 503); assert.ok(!response.data.result);
  assert.equal((await request('/api/state')).data.state.jobs.length, 0);
});
test('lost commit acknowledgment is recovered by retrying the original request', async t => {
  const store = new MemoryStore();
  const { request } = await fixture(t, store);
  const original = (await request('/api/state')).data.state;
  const staged = (await request('/api/turn', payload(original, CREATE))).data.state;
  const body = payload(staged, 'confirm this card', 'lost-response-commit');
  const transaction = store.transaction.bind(store);
  let fail = true;
  store.transaction = async (...args) => { const value = await transaction(...args); if (fail) { fail = false; throw new Error('Injected response loss after commit'); } return value; };
  assert.equal((await request('/api/turn', body)).status, 503);
  const retry = await request('/api/turn', body);
  assert.equal(retry.status, 200); assert.equal(retry.data.state.jobs.length, 1); assert.equal(retry.data.result.replayed, true);
});
test('malformed requests cannot bypass the current-revision requirement', async t => {
  const { request } = await fixture(t);
  assert.equal((await request('/api/turn', { text: CREATE, requestId: 'request-123' })).status, 400);
  assert.equal((await request('/api/turn', { text: 'x'.repeat(2000), requestId: 'request-123', expectedRevision: 0 })).status, 400);
});

test('HTTP payments are reviewed, committed and safely replayed once',async t=>{
  const {request}=await fixture(t);
  let state=(await request('/api/state')).data.state;
  state=(await request('/api/turn',payload(state,CREATE))).data.state;
  state=(await request('/api/turn',payload(state,'confirm this card'))).data.state;
  state=(await request('/api/turn',payload(state,'Record payment 500 for BK-1001 UPI'))).data.state;
  assert.equal(state.jobs[0].payments.length,0);
  const body=payload(state,'confirm payment','http-payment-retry');
  const first=await request('/api/turn',body),again=await request('/api/turn',body);
  assert.equal(first.status,200);assert.equal(again.status,200);
  assert.equal(again.data.state.jobs[0].payments.length,1);
  assert.equal(again.data.result.replayed,true);
  const reused=await request('/api/turn',{...body,text:'cancel draft'});
  assert.equal(reused.status,409);
  assert.equal(reused.data.state.jobs[0].payments[0].amountPaise,50000);
});

test('HTTP restore validates the file and requires explicit replacement before any change',async t=>{
  const {request}=await fixture(t);
  let state=(await request('/api/state')).data.state;
  state=(await request('/api/turn',payload(state,CREATE))).data.state;
  state=(await request('/api/turn',payload(state,'confirm this card'))).data.state;
  const backup=createBackup(state),body={backup,requestId:'http-restore-001',expectedRevision:state.revision};
  assert.equal((await request('/api/restore',body)).status,400);
  assert.equal((await request('/api/state')).data.state.revision,state.revision);
  const malformed=structuredClone(backup);malformed.workshop.jobs[0].advancePaise=999999;
  assert.equal((await request('/api/restore',{...body,backup:malformed,confirmation:'REPLACE_WORKSHOP'})).status,400);
  const restored=await request('/api/restore',{...body,confirmation:'REPLACE_WORKSHOP'});
  assert.equal(restored.status,200);
  assert.equal(restored.data.state.jobs[0].customer,'Seema');
  const repeated=await request('/api/restore',{...body,confirmation:'REPLACE_WORKSHOP'});
  assert.equal(repeated.status,200);assert.equal(repeated.data.result.replayed,true);
});

test('HTTP restore rejects a stale tab instead of replacing newer workshop data',async t=>{
  const {request}=await fixture(t);
  const initial=(await request('/api/state')).data.state,backup=createBackup(initial);
  await request('/api/turn',payload(initial,CREATE));
  const stale=await request('/api/restore',{backup,requestId:'restore-stale-tab',expectedRevision:initial.revision,confirmation:'REPLACE_WORKSHOP'});
  assert.equal(stale.status,409);assert.ok(stale.data.state.draft);
});

test('HTTP workshop details persist, validate and bind the request to its payload',async t=>{
  const {request}=await fixture(t);
  const initial=(await request('/api/state')).data.state;
  const profile={name:'Punjab Repair Centre',city:'Ludhiana',contact:''};
  const body={profile,requestId:'workshop-details-001',expectedRevision:initial.revision};
  assert.equal((await request('/api/profile',{...body,profile:{name:'X'}})).status,400);
  const first=await request('/api/profile',body);
  assert.equal(first.status,200);assert.deepEqual(first.data.state.profile,profile);
  assert.equal((await request('/api/profile',body)).data.result.replayed,true);
  assert.equal((await request('/api/profile',{...body,profile:{...profile,name:'Other shop'}})).status,409);
  assert.deepEqual((await request('/api/state')).data.state.profile,profile);
});

test('profile and restore endpoints reject cross-origin changes and malformed envelopes',async t=>{
  const {request}=await fixture(t);
  for(const endpoint of ['/api/profile','/api/restore']){
    assert.equal((await request(endpoint,{expectedRevision:0})).status,400);
    assert.equal((await request(endpoint,{requestId:'cross-origin-request',expectedRevision:0},{Origin:'https://unrelated.example'})).status,403);
  }
});
