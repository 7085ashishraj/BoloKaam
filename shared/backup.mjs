import { emptyWorkshop, SCHEMA_VERSION, RequestConflictError } from './workshop.mjs';
import { APPLIANCES, normalize } from './language.mjs';
import { ledgerTotals, PAYMENT_METHODS } from './ledger.mjs';
import { validateProfile, DEFAULT_PROFILE } from './profile.mjs';

export const MAX_BACKUP_BYTES=2*1024*1024;
export class BackupError extends Error { constructor(message){super(message);this.status=400;} }
const fail=message=>{throw new BackupError(message);};
const text=(value,label,max=180)=>{
  if(typeof value!=='string' || !normalize(value) || value.length>max) fail(`Invalid ${label} in backup.`);
  return normalize(value);
};
const date=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/u.test(value)
  && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0,10)===value;
const stamp=value=>typeof value==='string' && value.length<=40
  && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)
  && date(value.slice(0,10)) && !Number.isNaN(Date.parse(value));
const paise=(value,label,allowZero=true)=>{
  if(!Number.isSafeInteger(value)||value<(allowZero?0:1)||value>200000000) fail(`Invalid ${label} amount in backup.`);
  return value;
};
function cleanJob(input,index) {
  if(!input || typeof input!=='object' || Array.isArray(input)) fail(`Invalid job ${index+1}.`);
  if(typeof input.id!=='string'||!/^BK-\d{4,10}$/u.test(input.id)) fail('Invalid job ID in backup.');
  const job={id:input.id,customer:text(input.customer,'customer',60),appliance:text(input.appliance,'appliance',40),
    complaint:text(input.complaint,'problem'),partsPaise:paise(input.partsPaise,'parts'),
    labourPaise:paise(input.labourPaise,'labour'),advancePaise:paise(input.advancePaise,'advance'),
    pickupDate:input.pickupDate,status:input.status,version:input.version,
    createdAt:input.createdAt,updatedAt:input.updatedAt,isSample:input.isSample===true,payments:[],history:[]};
  if(!APPLIANCES.some(([name])=>name===job.appliance)) fail(`Unknown appliance in ${job.id}.`);
  if(!date(job.pickupDate)) fail(`Invalid pickup date in ${job.id}.`);
  if(!['Received','Ready','Collected'].includes(job.status)) fail(`Invalid status in ${job.id}.`);
  if(!Number.isSafeInteger(job.version)||job.version<1||!stamp(job.createdAt)||!stamp(job.updatedAt)) fail(`Invalid job history in ${job.id}.`);
  if(!Array.isArray(input.payments??[]) || (input.payments??[]).length>300) fail(`Too many payments in ${job.id}.`);
  const paymentIds=new Set();
  job.payments=(input.payments??[]).map(p=>{
    if(!p||typeof p!=='object') fail(`Invalid payment in ${job.id}.`);
    const id=text(p.id,'payment ID',90);
    if(paymentIds.has(id)) fail(`Duplicate payment ID in ${job.id}.`);
    paymentIds.add(id);
    if(!PAYMENT_METHODS.includes(p.method)||!stamp(p.at)) fail(`Invalid payment details in ${job.id}.`);
    return {id,amountPaise:paise(p.amountPaise,'payment',false),method:p.method,at:p.at};
  });
  if(ledgerTotals(job).balance<0) fail(`Payments exceed the estimate for ${job.id}.`);
  if(!Array.isArray(input.history??[]) || (input.history??[]).length>30) fail(`Invalid change history in ${job.id}.`);
  job.history=(input.history??[]).map(item=>{
    if(!item||!stamp(item.at)) fail(`Invalid history timestamp in ${job.id}.`);
    const result={at:item.at,action:text(item.action,'history action',100),
      transcripts:Array.isArray(item.transcripts)?item.transcripts.slice(-12).map(t=>text(t,'transcript',1800)):[]};
    for(const key of ['amountPaise','balanceBefore','balanceAfter']) if(item[key]!==undefined) result[key]=paise(item[key],key);
    if(item.method!==undefined && PAYMENT_METHODS.includes(item.method)) result.method=item.method;
    if(item.paymentId!==undefined) result.paymentId=text(item.paymentId,'payment ID',90);
    for(const side of ['before','after']) if(item[side] && typeof item[side]==='object') {
      result[side]={};
      for(const key of ['customer','appliance','complaint','partsPaise','labourPaise','advancePaise','pickupDate','status']) {
        const value=item[side][key];if(value===undefined)continue;
        if(key.endsWith('Paise'))result[side][key]=paise(value,'history '+key);
        else if(key==='pickupDate'){if(!date(value))fail('Invalid historical pickup date.');result[side][key]=value;}
        else if(key==='status'){if(!['Received','Ready','Collected'].includes(value))fail('Invalid historical status.');result[side][key]=value;}
        else result[side][key]=text(value,'history '+key,key==='complaint'?180:60);
      }
    }
    return result;
  });
  if(!job.history.length) job.history=[{at:job.createdAt,action:'Restored saved job',transcripts:[]}];
  return job;
}
export function validateBackup(backup) {
  if(typeof backup==='string') {
    if(new TextEncoder().encode(backup).length>MAX_BACKUP_BYTES) fail('Backup exceeds the 2 MB limit.');
    try {backup=JSON.parse(backup);} catch {fail('This file is not valid JSON.');}
  }
  if(!backup||backup.app!=='BoloKaam'||!backup.workshop||!Array.isArray(backup.workshop.jobs)) fail('Choose a BoloKaam workshop backup.');
  if(backup.formatVersion!==undefined && ![1,2].includes(backup.formatVersion)) fail('This backup version is not supported.');
  if(backup.workshop.jobs.length>1000) fail('This pilot supports up to 1,000 saved jobs per backup.');
  const jobs=backup.workshop.jobs.map(cleanJob),ids=new Set();
  for(const job of jobs) {if(ids.has(job.id)) fail('The backup contains duplicate job IDs.');ids.add(job.id);}
  let profile;
  try{profile=validateProfile(backup.workshop.profile??DEFAULT_PROFILE);}catch(error){fail(error.message);}
  return {jobs,profile,summary:{jobs:jobs.length,payments:jobs.reduce((sum,j)=>sum+j.payments.length,0),
    outstanding:jobs.reduce((sum,j)=>sum+ledgerTotals(j).balance,0),
    samples:jobs.filter(j=>j.isSample).length,exportedAt:stamp(backup.exportedAt)?backup.exportedAt:null}};
}
export function createBackup(state,now=new Date().toISOString()) {
  return {app:'BoloKaam',formatVersion:2,exportedAt:now,
    note:'Saved repair records and user-entered receipts. Unconfirmed drafts are excluded.',
    workshop:{schemaVersion:SCHEMA_VERSION,profile:state.profile??{...DEFAULT_PROFILE},jobs:structuredClone(state.jobs)}};
}
export function restoreBackup(previous,backup,request,now=new Date().toISOString()) {
  const validated=validateBackup(backup);
  const signature=JSON.stringify({operation:'restore',profile:validated.profile,jobs:validated.jobs,confirmation:request.confirmation});
  const replay=previous.requests.find(r=>r.id===request.requestId);
  if(replay) {
    if(replay.signature!==signature) throw new RequestConflictError(previous);
    return {state:previous,result:{...replay.result,replayed:true}};
  }
  if(request.confirmation!=='REPLACE_WORKSHOP') fail('Review the backup and explicitly confirm replacement.');
  const state=emptyWorkshop();
  state.jobs=validated.jobs;
  state.profile=validated.profile;
  state.practice=previous.practice===true;
  state.nextJobNumber=Math.max(1001,...state.jobs.map(j=>Number(j.id.slice(3))+1));
  state.revision=previous.revision+1;
  const result={message:`Restored ${state.jobs.length} saved jobs. Unconfirmed cards were not imported.`,
    hindi:`${state.jobs.length} सेव किए हुए काम बहाल हुए। अधूरे कार्ड आयात नहीं हुए।`,level:'info',restored:true};
  state.events=[{id:globalThis.crypto.randomUUID(),at:now,text:'Restored workshop backup after explicit confirmation',
    reply:result.message,hindi:result.hindi,level:'info',source:'button',committedJobId:null}];
  state.requests=[{id:request.requestId,signature,result}];
  return {state,result};
}
