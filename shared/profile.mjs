import { normalize } from './language.mjs';

export const DEFAULT_PROFILE={name:'Your repair workshop',city:'',contact:''};
export function validateProfile(value) {
  const name=normalize(value?.name),city=normalize(value?.city),contact=normalize(value?.contact);
  if(name.length<2 || name.length>60 || city.length>80 || contact.length>20)
    throw new Error('Use a workshop name of 2–60 characters and a short city/contact.');
  if(contact && !/^(?:\+?91[ -]?)?[6-9]\d{9}$/u.test(contact))
    throw new Error('Use an Indian mobile number, optionally starting with +91, or leave contact blank.');
  return {name,city,contact};
}
export function applyProfile(previous,value,request,now=new Date().toISOString()) {
  let profile;
  try {profile=validateProfile(value);} catch(error){error.status=400;throw error;}
  const signature=JSON.stringify({operation:'profile',profile});
  const receipt=previous.requests.find(r=>r.id===request.requestId);
  if(receipt) {
    if(receipt.signature!==signature) throw Object.assign(new Error('This request ID already belongs to another change.'),{status:409,state:previous});
    return {state:previous,result:{...receipt.result,replayed:true}};
  }
  const state=structuredClone(previous);
  state.profile=profile;state.revision++;
  const result={message:'Workshop details saved.',hindi:'वर्कशॉप की जानकारी सेव हुई।',level:'info'};
  state.requests=[...state.requests,{id:request.requestId,signature,result}].slice(-160);
  state.events.unshift({id:globalThis.crypto.randomUUID(),at:now,text:'Updated workshop name and receipt contact',
    reply:result.message,hindi:result.hindi,source:'button',level:'info',committedJobId:null});
  state.events=state.events.slice(0,80);
  return {state,result};
}
