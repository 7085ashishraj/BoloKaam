import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {FileStore} from '../server/store.mjs';
import {applyTurn} from '../shared/workshop.mjs';
import {ledgerTotals} from '../shared/ledger.mjs';
const NOW='2026-12-04T10:00:00+05:30';
async function disk(t){
  const directory=await mkdtemp(join(tmpdir(),'bolokaam-store-')),file=join(directory,'workshops.json');
  t.after(async()=>{await unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e;});await rmdir(directory);});
  return file;
}
test('file storage refuses reads and writes until connection succeeds',async t=>{
  const store=new FileStore(await disk(t));
  await assert.rejects(()=>store.read('shop-1'),/not ready/);
  await assert.rejects(()=>store.transaction('shop-1',state=>({state,result:{}})),/not ready/);
});
test('a malformed existing file stays untouched and cannot be replaced with an empty workshop',async t=>{
  const file=await disk(t);await writeFile(file,'incomplete original data');
  const store=new FileStore(file);
  await assert.rejects(()=>store.connect(),/Could not read/);
  await assert.rejects(()=>store.transaction('shop-1',state=>({state,result:{}})),/not ready/);
  assert.equal(await readFile(file,'utf8'),'incomplete original data');
});
test('saved repair and payment receipts survive a real file-store restart',async t=>{
  const file=await disk(t),store=new FileStore(file);await store.connect();
  let count=0;
  const turn=text=>store.transaction('shop-1',state=>applyTurn(state,{text,requestId:'file-store-'+(++count)},NOW));
  await turn('Create a mixer repair for Seema motor not running parts 1200 labour 200 advance 300 pickup tomorrow');
  await turn('confirm this card');
  await turn('Record payment 500 for BK-1001 cash');
  const confirmation={text:'confirm payment',requestId:'file-restarted-payment'};
  await store.transaction('shop-1',state=>applyTurn(state,confirmation,NOW));await store.close();
  const reopened=new FileStore(file);await reopened.connect();
  const again=await reopened.transaction('shop-1',state=>applyTurn(state,confirmation,NOW));
  assert.equal(again.result.replayed,true);
  assert.equal(again.state.jobs[0].payments.length,1);
  assert.deepEqual(ledgerTotals(again.state.jobs[0]),{estimate:140000,paid:80000,balance:60000});
  assert.equal((await reopened.read('other-shop')).jobs.length,0);
  await reopened.close();
});
