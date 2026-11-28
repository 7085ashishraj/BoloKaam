import assert from 'node:assert/strict';
const base = process.env.APP_URL || 'http://127.0.0.1:3000';
let cookie = '';
async function api(path, body) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET', headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  const data = await response.json();
  assert.equal(response.status, 200, JSON.stringify(data));
  return data;
}
function command(state, text, requestId = crypto.randomUUID()) {
  return { text, expectedRevision: state.revision, requestId, source: 'example', draftId: state.draft?.id, draftVersion: state.draft?.version };
}
const home = await fetch(base);
assert.equal(home.status, 200);
const html = await home.text();
assert.match(html, /BoloKaam/);
assert.match(html, /assets\/index-/);
const health = await api('/api/health');
assert.equal(health.ready, true);
assert.equal(health.apiKeysRequired, false);
let state = (await api('/api/state')).state;
state = (await api('/api/turn', command(state, 'Create a mixer repair for Seema. Motor is not running. Parts 1200, labour 200, advance 300, pickup 30 November 2026.'))).state;
assert.equal(state.jobs.length, 0);
state = (await api('/api/turn', command(state, 'Change parts to 1000; labour stays the same.'))).state;
assert.equal(state.draft.fields.partsPaise, 100000);
const confirmation = command(state, 'confirm this card');
let outcome = await api('/api/turn', confirmation);
assert.equal(outcome.state.jobs.length, 1);
assert.equal(outcome.state.jobs[0].partsPaise + outcome.state.jobs[0].labourPaise - outcome.state.jobs[0].advancePaise, 90000);
outcome = await api('/api/turn', confirmation);
assert.equal(outcome.state.jobs.length, 1);
assert.equal(outcome.result.replayed, true);
outcome = await api('/api/turn', command(outcome.state, 'Find job BK-1001'));
assert.deepEqual(outcome.result.view, ['BK-1001']);
assert.match(outcome.result.message, /900/);
console.log(JSON.stringify({ result: 'passed', app: 'BoloKaam', storage: health.storage,
  checks: ['main screen', 'no API keys', 'create draft', 'correct amount', 'confirm', 'retry without duplicate', 'retrieve saved values'],
  input: 'synthetic text; not an audio accuracy test' }, null, 2));
