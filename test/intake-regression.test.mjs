import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTurn, emptyWorkshop } from '../shared/workshop.mjs';
import { moneyValue, segments } from '../shared/language.mjs';
const NOW='2026-12-04T10:00:00+05:30';
let seq=0;
const turn=(state,text)=>applyTurn(state,{text,requestId:`intake-test-${++seq}`},NOW);

for(const [phrase,name] of [["Aditya's mixer motor not running",'Aditya'],["Neha Sharma’s mixer motor not running",'Neha Sharma'],["Create a mixer repair for O’Brien’s mixer motor not running","O'Brien"]]){
  test('English possessive intake: '+phrase,()=>{
    const outcome=turn(emptyWorkshop(),phrase+' parts 1200 labour 200 advance 300 pickup tomorrow');
    assert.equal(outcome.state.draft.fields.customer,name);
    assert.equal(outcome.result.level,'confirm');
  });
}

test('asking about cancelling or saved jobs keeps the current incomplete card',()=>{
  const original=turn(emptyWorkshop(),'Create a mixer repair. Motor not running.').state;
  for(const question of ['How do I cancel this draft?','How many jobs are ready?']){
    const outcome=turn(original,question);
    assert.equal(outcome.state.draft.id,original.draft.id);
    assert.equal(outcome.state.draft.fields.customer,null);
  }
});

test('real demo regression: unpunctuated dictation separates customer, fault and amounts',()=>{
  const {state,result}=turn(emptyWorkshop(),'Create a mixer repair for Aditya motor is not running parts 1200 rupees labour 200 rupees advance 300 rupees pickup 6 December 2026');
  assert.equal(state.draft.fields.customer,'Aditya');
  assert.equal(state.draft.fields.complaint,'motor is not running');
  assert.equal(state.draft.fields.partsPaise,120000);
  assert.equal(result.level,'confirm');
});
test('a multiword customer name survives an adjacent unpunctuated fault',()=>{
  const {state}=turn(emptyWorkshop(),'New repair for Asha Devi fan not working parts 400 labour 200 advance 0 pickup tomorrow');
  assert.equal(state.draft.fields.customer,'Asha Devi');
  assert.equal(state.draft.fields.complaint,'fan not working');
});
test('explicit labels do not leak into names or overlap one another',()=>{
  const text='customer name is Ravi Kumar appliance fan problem no power parts 100 labour 200 advance received 0 pickup tomorrow';
  assert.equal(segments(text).customer,'is Ravi Kumar');
  const {state}=turn(emptyWorkshop(),'Create repair '+text);
  assert.equal(state.draft.fields.customer,'Ravi Kumar');
  assert.equal(state.draft.fields.complaint,'no power');
});
test('confirmation while a customer is missing cannot become the customer name',()=>{
  let state=turn(emptyWorkshop(),'Create a mixer repair').state;
  state=turn(state,'confirm this card').state;
  assert.equal(state.draft.fields.customer,null);
  assert.equal(state.draft.waiting,'customer');
  assert.equal(state.jobs.length,0);
});
test('typed negative amounts after correction cues cannot be converted to positive charges',()=>{
  for(const text of ['to -500 rupees','is -20','cost −200','minus five hundred'])
    assert.equal(moneyValue(text).error,'negative',text);
});
test('ambiguous amounts require an exact amount',()=>{
  for(const text of ['200 or 300','200 ya 300','200-300'])
    assert.equal(moneyValue(text).error,'ambiguous_amount',text);
});
test('an explicit self-correction uses the corrected amount',()=>{
  assert.equal(moneyValue('1200 sorry 1000 rupees').value,100000);
});
test('unrecognized spoken money blocks confirmation instead of keeping a stale price',()=>{
  let state=turn(emptyWorkshop(),'Create a mixer repair for Ravi motor not running parts 100 labour 200 advance 0 pickup tomorrow').state;
  state=turn(state,'Change parts to something unclear').state;
  assert.ok(state.draft.issues.partsPaise);
  assert.equal(turn(state,'confirm this card').state.jobs.length,0);
});
