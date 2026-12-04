import test from 'node:test';
import assert from 'node:assert/strict';
import {applyTurn,emptyWorkshop,totals} from '../shared/workshop.mjs';
import {createBackup,validateBackup,restoreBackup} from '../shared/backup.mjs';
const NOW='2026-12-04T10:00:00+05:30';
let seq=0;
const turn=(s,text)=>applyTurn(s,{text,requestId:`backup-turn-${++seq}`},NOW).state;
function saved(){return turn(turn(emptyWorkshop(),'Create a mixer repair for Seema motor not running parts 1200 labour 200 advance 300 pickup tomorrow'),'confirm this card');}
function backup(){let s=turn(saved(),'Record payment 500 for BK-1001 UPI');s=turn(s,'confirm payment');return createBackup(s,NOW);}
const request={requestId:'restore-fixture-001',confirmation:'REPLACE_WORKSHOP'};
test('backup round trip retains saved jobs, received payments and exact balances',()=>{
  const original=backup();
  const outcome=restoreBackup(emptyWorkshop(),original,request,NOW);
  assert.equal(outcome.state.jobs[0].payments[0].amountPaise,50000);
  assert.equal(totals(outcome.state.jobs[0]).balance,60000);
  assert.equal(outcome.state.nextJobNumber,1002);
  assert.equal(outcome.state.draft,null);
});
test('unconfirmed jobs are excluded from backups',()=>{
  const s=turn(emptyWorkshop(),'Create a repair for Ravi');
  assert.equal(createBackup(s,NOW).workshop.jobs.length,0);
});
test('legacy workshop exports without payments can be restored',()=>{
  const old=saved(); delete old.jobs[0].payments;
  const result=validateBackup({app:'BoloKaam',workshop:old});
  assert.equal(result.jobs[0].payments.length,0);
  assert.equal(result.summary.outstanding,110000);
});
test('restore requires explicit replacement confirmation and does not mutate current data',()=>{
  const current=saved(),before=structuredClone(current);
  assert.throws(()=>restoreBackup(current,backup(),{requestId:'no-confirmation'},NOW),/explicitly confirm/);
  assert.deepEqual(current,before);
});
test('a repeated restore request returns its receipt and preserves later edits',()=>{
  const originalBackup=backup();
  let first=restoreBackup(emptyWorkshop(),originalBackup,request,NOW).state;
  first=turn(first,'Create a fan repair for Ravi no power parts 0 labour 100 advance 0 pickup tomorrow');
  const again=restoreBackup(first,originalBackup,request,NOW);
  assert.equal(again.result.replayed,true);
  assert.ok(again.state.draft);
});
test('duplicate jobs and duplicate payment IDs are rejected',()=>{
  const jobs=backup();jobs.workshop.jobs.push(structuredClone(jobs.workshop.jobs[0]));
  assert.throws(()=>validateBackup(jobs),/duplicate job IDs/i);
  const payments=backup();payments.workshop.jobs[0].payments.push({...payments.workshop.jobs[0].payments[0]});
  assert.throws(()=>validateBackup(payments),/Duplicate payment ID/);
});
test('invalid amounts, impossible dates and unknown statuses cannot enter the workshop',()=>{
  for(const [key,value] of [['partsPaise',-1],['advancePaise',99999999],['pickupDate','2026-02-30'],['status','Paid and verified']]) {
    const data=backup();data.workshop.jobs[0][key]=value;
    assert.throws(()=>validateBackup(data),undefined,key);
  }
});
test('backup restore rebuilds known fields and ignores injected privileged state',()=>{
  const data=backup();data.workshop.admin=true;data.workshop.jobs[0].secret='not imported';
  const restored=restoreBackup(emptyWorkshop(),data,request,NOW).state;
  assert.equal(restored.admin,undefined);
  assert.equal(restored.jobs[0].secret,undefined);
});
test('foreign files, malformed JSON and unsupported backup versions fail clearly',()=>{
  assert.throws(()=>validateBackup('{broken'),/valid JSON/);
  assert.throws(()=>validateBackup({app:'Other',workshop:{jobs:[]}}),/BoloKaam/);
  const future=backup();future.formatVersion=99;
  assert.throws(()=>validateBackup(future),/version/);
});
test('practice-created jobs remain explicitly fictional in backups',()=>{
  let state={...emptyWorkshop(),practice:true};
  state=turn(state,'Create a fan repair for Ravi no power parts 0 labour 100 advance 0 pickup tomorrow');
  state=turn(state,'confirm this card');
  assert.equal(state.jobs[0].isSample,true);
  assert.equal(validateBackup(createBackup(state,NOW)).summary.samples,1);
});
