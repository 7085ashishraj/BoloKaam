import test from 'node:test';
import assert from 'node:assert/strict';
import {applyProfile,validateProfile} from '../shared/profile.mjs';
import {emptyWorkshop} from '../shared/workshop.mjs';
import {createBackup,restoreBackup} from '../shared/backup.mjs';
const NOW='2026-12-04T10:00:00+05:30';
const profile={name:'Punjab Repair Centre',city:'Ludhiana',contact:'+919876543210'};

test('workshop details retain Hindi text and normalize whitespace',()=>{
  assert.deepEqual(validateProfile({name:'  सीमा   रिपेयर  ',city:' पटियाला ',contact:''}),{name:'सीमा रिपेयर',city:'पटियाला',contact:''});
});
test('invalid contact or workshop name is rejected without changing state',()=>{
  for(const value of [{name:'A'},{name:'a'.repeat(61)},{...profile,contact:'1234'},{...profile,city:'x'.repeat(81)}])
    assert.throws(()=>validateProfile(value));
  const original=emptyWorkshop();
  assert.throws(()=>applyProfile(original,{name:'X'},{requestId:'profile-invalid'},NOW));
  assert.equal(original.revision,0);
});
test('repeating a profile request does not add another change event',()=>{
  const request={requestId:'profile-repeat-001'};
  const first=applyProfile(emptyWorkshop(),profile,request,NOW);
  const second=applyProfile(first.state,profile,request,NOW);
  assert.equal(second.result.replayed,true);assert.equal(second.state.events.length,1);
  assert.throws(()=>applyProfile(second.state,{...profile,name:'Another shop'},request,NOW),/request ID/);
});
test('backup restore retains workshop identity and rejects changed-profile request reuse',()=>{
  const source=applyProfile(emptyWorkshop(),profile,{requestId:'profile-before-backup'},NOW).state;
  const backup=createBackup(source,NOW),request={requestId:'restore-with-profile',confirmation:'REPLACE_WORKSHOP'};
  const first=restoreBackup(emptyWorkshop(),backup,request,NOW);
  assert.deepEqual(first.state.profile,profile);
  const changed=structuredClone(backup);changed.workshop.profile.name='Another shop';
  assert.throws(()=>restoreBackup(first.state,changed,request,NOW),/request ID/);
});
