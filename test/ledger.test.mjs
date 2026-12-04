import test from 'node:test';
import assert from 'node:assert/strict';
import {applyTurn,emptyWorkshop,totals,RequestConflictError} from '../shared/workshop.mjs';
import {ledgerTotals,workshopSummary,receiptText} from '../shared/ledger.mjs';
import {moneyValue} from '../shared/language.mjs';
const NOW='2026-12-04T10:00:00+05:30';
let seq=0;
const turn=(state,text,extra={})=>applyTurn(state,{text,requestId:`ledger-test-${++seq}`,...extra},NOW);
function add(state=emptyWorkshop(),name='Seema',appliance='mixer') {
  state=turn(state,`Create a ${appliance} repair for ${name}. Motor is not running. Parts 1200 labour 200 advance 300 pickup tomorrow`).state;
  return turn(state,'confirm this card').state;
}
function pay(state=add(),amount='500',extra='') {
  state=turn(state,`Record payment ${amount} for BK-1001 cash ${extra}`).state;
  return turn(state,'confirm payment').state;
}
test('received money is a separate confirmed ledger entry, not another advance',()=>{
  const original=add(),staged=turn(original,'Record payment 500 for BK-1001 UPI');
  assert.equal(staged.state.jobs[0].payments.length,0);
  assert.equal(staged.state.draft.kind,'payment');
  const saved=turn(staged.state,'confirm payment').state.jobs[0];
  assert.equal(saved.advancePaise,30000);
  assert.equal(saved.payments[0].amountPaise,50000);
  assert.equal(saved.payments[0].method,'UPI');
  assert.deepEqual(ledgerTotals(saved),{estimate:140000,paid:80000,balance:60000});
  assert.equal(saved.history.at(-1).action,'Payment recorded');
});
test('a retried payment confirmation cannot collect money twice',()=>{
  const draft=turn(add(),'Record payment 500 for BK-1001 cash').state;
  const once=turn(draft,'confirm payment',{requestId:'payment-safe-retry'});
  const twice=turn(once.state,'confirm payment',{requestId:'payment-safe-retry'});
  assert.equal(twice.state.jobs[0].payments.length,1);
  assert.equal(twice.result.paymentId,once.result.paymentId);
  assert.equal(twice.result.replayed,true);
});
test('a request ID reused for a different instruction is rejected',()=>{
  const first=turn(add(),'Record payment 500 for BK-1001 cash',{requestId:'one-payload-only'});
  assert.throws(()=>turn(first.state,'Record payment 900 for BK-1001',{requestId:'one-payload-only'}),RequestConflictError);
  assert.equal(first.state.draft.payment.amountPaise,50000);
});
test('negative and zero received payments cannot be confirmed',()=>{
  for(const amount of ['minus 500','-500','0']) {
    const draft=turn(add(),`Record payment ${amount} for BK-1001`).state;
    assert.ok(draft.draft.issues.paymentAmountPaise);
    assert.equal(turn(draft,'confirm payment').state.jobs[0].payments.length,0);
  }
});
test('overpayment is clarified and an explicit correction restores confirmation',()=>{
  let state=turn(add(),'Record payment 2000 for BK-1001').state;
  assert.equal(state.draft.issues.paymentAmountPaise,'exceeds_balance');
  state=turn(state,'Change payment to 500 cash').state;
  assert.equal(state.draft.payment.amountPaise,50000);
  assert.equal(turn(state,'confirm payment').state.jobs[0].payments.length,1);
});
test('a future payment promise does not become money received',()=>{
  const result=turn(add(),'Record payment 500 for BK-1001 will pay tomorrow');
  assert.equal(result.state.draft,null);
  assert.equal(result.state.jobs[0].payments.length,0);
});
test('an unknown named payer cannot charge a previously selected job',()=>{
  const original=add();
  for(const text of ['Record payment 500 from Zoya','Zoya paid 500','Record payment 500 for Zoya']) {
    const result=turn(original,text);
    assert.equal(result.state.draft,null,text);
    assert.deepEqual(result.state.jobs,original.jobs,text);
  }
});
test('a payment with no job identity asks which job even when one job is selected',()=>{
  const result=turn(add(),'Record payment 500');
  assert.equal(result.state.draft,null);
  assert.equal(result.result.level,'clarify');
});
test('duplicate customers require a specific job before recording a payment',()=>{
  const original=add(add(),'Seema','fan');
  let state=turn(original,'Record payment 500 for Seema').state;
  assert.equal(state.pendingChoice.kind,'payment');
  state=turn(state,'BK-1002').state;
  assert.equal(state.draft.jobId,'BK-1002');
  state=turn(state,'confirm payment').state;
  assert.equal(state.jobs[0].payments.length,0);
  assert.equal(state.jobs[1].payments.length,1);
});
test('customer matching respects whole names instead of substring matches',()=>{
  const original=add(add(emptyWorkshop(),'Ravi'),'Aravind');
  const result=turn(original,'Record payment 500 for Aravind');
  assert.equal(result.state.draft.jobId,'BK-1002');
});
test('a fractional rupee payment retains exact paise',()=>{
  const state=pay(add(),'0.50');
  assert.equal(state.jobs[0].payments[0].amountPaise,50);
  assert.equal(totals(state.jobs[0]).balance,109950);
});
test('collection with outstanding money cannot silently settle the debt',()=>{
  let state=turn(add(),'Mark BK-1001 collected').state;
  assert.equal(state.draft.issues.collection,'unpaid');
  assert.equal(turn(state,'confirm collection').state.jobs[0].status,'Received');
  state=turn(state,'collect with unpaid balance').state;
  state=turn(state,'confirm collection').state;
  assert.equal(state.jobs[0].status,'Collected');
  assert.equal(totals(state.jobs[0]).balance,110000);
  assert.equal(workshopSummary(state,NOW).outstanding,110000);
});
test('full payment and collection commit together after one reviewed confirmation',()=>{
  const original=add();
  const staged=turn(original,'Collect BK-1001 full payment cash').state;
  assert.equal(staged.draft.payment.amountPaise,110000);
  assert.equal(staged.jobs[0].status,'Received');
  const state=turn(staged,'confirm payment').state;
  assert.equal(state.jobs[0].status,'Collected');
  assert.equal(state.jobs[0].payments.length,1);
  assert.equal(totals(state.jobs[0]).balance,0);
});
test('saying a payment was not received cancels a pending payment card',()=>{
  const draft=turn(add(),'Record payment 500 for BK-1001').state;
  const result=turn(draft,'payment not received');
  assert.equal(result.state.draft,null);
  assert.equal(result.state.jobs[0].payments.length,0);
});
test('a price correction cannot reduce the estimate below money already recorded',()=>{
  const paid=pay();
  const update=turn(paid,'Change parts for BK-1001 to 100').state;
  assert.ok(update.draft);
  assert.equal(turn(update,'confirm this card').state.jobs[0].partsPaise,120000);
});
test('repair-field edits cannot accidentally change a pending payment amount',()=>{
  const draft=turn(add(),'Record payment 500 for BK-1001').state;
  const result=turn(draft,'Change parts to 900');
  assert.equal(result.state.draft.payment.amountPaise,50000);
  assert.equal(result.result.level,'clarify');
});
test('daily recorded receipts count advances and payments once, excluding sample records',()=>{
  const state=pay();
  const report=workshopSummary(state,NOW);
  assert.equal(report.recordedToday,80000);
  assert.equal(report.todayPayments.length,2);
  const fictional=turn(emptyWorkshop(),'load sample jobs').state;
  assert.equal(workshopSummary(fictional,NOW).recordedToday,0);
  assert.equal(workshopSummary(fictional,NOW).sampleCount,3);
});
test('daily voice report uses stored receipts and does not stage a transaction',()=>{
  const result=turn(pay(),'How much money did I receive today?');
  assert.equal(result.state.draft,null);
  assert.equal(result.result.report.recordedToday,80000);
});
test('a customer receipt reflects the committed balance and payment total',()=>{
  const text=receiptText(pay().jobs[0],'Ravi Repair Care');
  assert.match(text,/Ravi Repair Care/);
  assert.match(text,/Recorded paid: ₹800/);
  assert.match(text,/Balance due: ₹600/);
});

test('financial questions about a named customer never become received payments or a global total',()=>{
  const original=pay(add(),'500');
  const known=turn(original,'How much has Seema paid?');
  assert.equal(known.state.draft,null);assert.match(known.result.message,/800/);
  assert.equal(known.result.report,undefined);
  const unknown=turn(original,'How much has Rahul paid?');
  assert.equal(unknown.state.draft,null);assert.deepEqual(unknown.result.view,[]);
});
test('Hindi money questions about an unknown customer cannot return a workshop-wide total',()=>{
  const original=add(undefined,'सीमा');
  const known=turn(original,'सीमा ने कितना पैसा दिया?');
  assert.equal(known.state.draft,null);assert.equal(known.result.report,undefined);assert.deepEqual(known.result.view,['BK-1001']);
  const unknown=turn(original,'राहुल ने कितना पैसा दिया?');
  assert.equal(unknown.state.draft,null);assert.equal(unknown.result.report,undefined);assert.deepEqual(unknown.result.view,[]);
});
test('a status instruction cannot overwrite an unfinished repair card',()=>{
  const original=turn(add(),'Create a fan repair for Ravi no power parts 0 labour 100 advance 0 pickup tomorrow').state;
  const next=turn(original,'Mark BK-1001 ready');
  assert.equal(next.state.draft.id,original.draft.id);
  assert.equal(next.state.draft.fields.customer,'Ravi');
  assert.equal(next.state.jobs[0].status,'Received');
});
test('negating collection preserves an unpaid repair and a reviewed payment',()=>{
  let s=turn(add(),'Record payment 500 for BK-1001 cash and mark collected').state;
  s=turn(s,'Do not collect').state;
  assert.equal(s.draft.targetStatus,null);
  assert.equal(s.draft.payment.amountPaise,50000);
  s=turn(s,'confirm payment').state;
  assert.equal(s.jobs[0].status,'Received');
  assert.equal(ledgerTotals(s.jobs[0]).balance,60000);
});
test('a price change audit retains before and after values across backup restore',async()=>{
  const {createBackup,restoreBackup}=await import('../shared/backup.mjs');
  let s=turn(add(),'Change parts for BK-1001 to 1000').state;
  s=turn(s,'confirm this card').state;
  assert.equal(s.jobs[0].partsPaise,100000);
  const restored=restoreBackup(emptyWorkshop(),createBackup(s,NOW),{requestId:'history-restore',confirmation:'REPLACE_WORKSHOP'},NOW).state;
  const update=restored.jobs[0].history.at(-1);
  assert.equal(update.before.partsPaise,120000);assert.equal(update.after.partsPaise,100000);
});
test('individually dictated digits retain the full amount',()=>{
  assert.equal(moneyValue('one two zero zero rupees').value,120000);
  assert.equal(moneyValue('एक दो शून्य शून्य रुपये').value,120000);
});
