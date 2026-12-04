import assert from 'node:assert/strict';
import {createBackup} from '../shared/backup.mjs';
import {ledgerTotals} from '../shared/ledger.mjs';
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
state=outcome.state;
state=(await api('/api/turn',command(state,'Record payment 500 rupees for BK-1001 UPI'))).state;
assert.equal(state.jobs[0].payments.length,0);
const payment=command(state,'confirm payment');
outcome=await api('/api/turn',payment);
assert.equal(outcome.state.jobs[0].payments.length,1);
assert.deepEqual(ledgerTotals(outcome.state.jobs[0]),{estimate:120000,paid:80000,balance:40000});
outcome=await api('/api/turn',payment);
assert.equal(outcome.result.replayed,true);
assert.equal(outcome.state.jobs[0].payments.length,1);
state=(await api('/api/turn',command(outcome.state,'Mark BK-1001 collected'))).state;
assert.equal(state.draft.issues.collection,'unpaid');
state=(await api('/api/turn',command(state,'Collect with unpaid balance on credit'))).state;
state=(await api('/api/turn',command(state,'confirm this card'))).state;
assert.equal(state.jobs[0].status,'Collected');
assert.equal(ledgerTotals(state.jobs[0]).balance,40000);
state=(await api('/api/profile',{profile:{name:'BoloKaam Test Workshop',city:'Ludhiana',contact:''},
  requestId:crypto.randomUUID(),expectedRevision:state.revision})).state;
const backup=createBackup(state);
const restore={backup,requestId:crypto.randomUUID(),expectedRevision:state.revision,confirmation:'REPLACE_WORKSHOP'};
outcome=await api('/api/restore',restore);
assert.equal(outcome.state.jobs[0].payments.length,1);
assert.equal(outcome.state.jobs[0].status,'Collected');
assert.equal(outcome.state.profile.name,'BoloKaam Test Workshop');
assert.equal(ledgerTotals(outcome.state.jobs[0]).balance,40000);
outcome=await api('/api/restore',restore);
assert.equal(outcome.result.replayed,true);
console.log(JSON.stringify({ result: 'passed', app: 'BoloKaam', storage: health.storage,
  checks: ['main screen', 'no API keys', 'create draft', 'correct amount', 'confirm', 'retry without duplicate',
    'retrieve saved values','received payment ledger','payment retry without duplicate','unpaid collection guard',
    'explicit collection on credit','workshop details','backup restore with payments','restore retry receipt'],
  input: 'synthetic text; not an audio accuracy test' }, null, 2));
