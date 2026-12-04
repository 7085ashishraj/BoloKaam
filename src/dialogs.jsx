import React,{useEffect,useRef,useState} from 'react';
import {Icon,Mark,Modal} from './ui.jsx';
import {FIELD_NAMES} from '../shared/workshop.mjs';
import {money} from '../shared/language.mjs';
import {ledgerTotals,PAYMENT_METHODS} from '../shared/ledger.mjs';
import {validateBackup,MAX_BACKUP_BYTES} from '../shared/backup.mjs';
import {validateProfile,DEFAULT_PROFILE} from '../shared/profile.mjs';

export function EditDialog({draft,onClose,onSubmit,busy}){
  const [field,setField]=useState('customer');
  const [value,setValue]=useState(draft.fields.customer??'');
  const [error,setError]=useState('');
  const labels={customer:'customer',appliance:'appliance',complaint:'problem',partsPaise:'parts',
    labourPaise:'labour',advancePaise:'advance received',pickupDate:'pickup'};
  function select(key){setField(key);setError('');const value=draft.fields[key];setValue(value==null?'':key.endsWith('Paise')?String(value/100):value);}
  async function submit(e){e.preventDefault();try{await onSubmit(`Change ${labels[field]} to ${value}${field.endsWith('Paise')?' rupees':''}`);}catch(e){setError(e.message);}}
  return <Modal title="Correct the repair card" onClose={onClose}>
    <p className="modal-intro">The corrected details will be read back before you confirm.</p>
    <form onSubmit={submit} className="dialog-form">
      <label className="form-label">Detail<select value={field} onChange={e=>select(e.target.value)}>{Object.entries(FIELD_NAMES).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label className="form-label">Correct value<input autoFocus required maxLength={field==='complaint'?180:60}
        type={field==='pickupDate'?'date':field.endsWith('Paise')?'number':'text'} min={field.endsWith('Paise')?'0':undefined}
        step={field.endsWith('Paise')?'.01':undefined} value={value} onChange={e=>setValue(e.target.value)}/></label>
      {error&&<p role="alert" className="form-error">{error}</p>}
      <button className="primary-button full" disabled={busy||!value.trim()}>Review correction</button>
    </form>
  </Modal>;
}

export function PaymentDialog({job,draft,onClose,onSubmit,busy,collect=false}){
  const t=ledgerTotals(job),editing=draft?.kind==='payment';
  const [amount,setAmount]=useState(editing&&draft.payment.amountPaise!=null?String(draft.payment.amountPaise/100):String(t.balance/100));
  const [method,setMethod]=useState(editing?draft.payment.method:'Unspecified');
  const [collection,setCollection]=useState(editing?draft.targetStatus==='Collected':collect);
  const [error,setError]=useState('');
  async function submit(e){
    e.preventDefault();setError('');
    const methodWords=method==='Unspecified'?'':method;
    const command=editing
      ? `Change payment to ${amount} rupees ${methodWords}${collection?' and mark collected':' keep repair open'}`
      : `Record payment ${amount} rupees for ${job.id} ${methodWords}${collection?' and mark collected':''}`;
    try{await onSubmit(command);}catch(e){setError(e.message);}
  }
  return <Modal title={editing?'Correct the payment':'Record money received'} onClose={onClose}>
    <div className="job-context"><span>{job.id} · {job.appliance}</span><strong>{job.customer}</strong><p>Balance due <b>{money(t.balance)}</b></p></div>
    <form onSubmit={submit} className="dialog-form">
      <label className="form-label">Amount received (₹)<input autoFocus required type="number" min="0.01" max={t.balance/100} step=".01" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <label className="form-label">How was it received?<select value={method} onChange={e=>setMethod(e.target.value)}>{PAYMENT_METHODS.map(method=><option key={method} value={method}>{method==='Unspecified'?'Not specified':method}</option>)}</select></label>
      {job.status!=='Collected'&&<label className="checkbox-label"><input type="checkbox" checked={collection} onChange={e=>setCollection(e.target.checked)}/><span>Also record that the customer collected this repair</span></label>}
      <p className="help-note">This records money you say you received. It does not make or verify a bank transfer. You will review the amount before saving.</p>
      {error&&<p role="alert" className="form-error">{error}</p>}
      <button className="primary-button full" disabled={busy}>Review payment</button>
    </form>
  </Modal>;
}

export function BackupDialog({state,onClose,onExport,onRestore,busy}){
  const [backup,setBackup]=useState(null),[preview,setPreview]=useState(null),[confirm,setConfirm]=useState('');
  const [error,setError]=useState(''),[reading,setReading]=useState(false);
  const pending=useRef(null);
  async function read(e){
    const file=e.target.files?.[0];setError('');setBackup(null);setPreview(null);setConfirm('');pending.current=null;
    if(!file)return;
    if(file.size>MAX_BACKUP_BYTES){setError('Choose a backup smaller than 2 MB.');return;}
    setReading(true);
    try{const raw=await file.text(),validated=validateBackup(raw);setBackup(JSON.parse(raw));setPreview(validated.summary);}
    catch(e){setError(e.message);}finally{setReading(false);}
  }
  async function restore(e){
    e.preventDefault();if(!backup||confirm!=='RESTORE')return;setError('');
    const request=pending.current??{requestId:crypto.randomUUID(),expectedRevision:state.revision,confirmation:'REPLACE_WORKSHOP'};
    pending.current=request;
    try{await onRestore(backup,request);}catch(e){setError(e.message);if(e.state){pending.current=null;setConfirm('');}}
  }
  return <Modal title="Backup & restore" onClose={onClose} wide>
    <div className="backup-export"><div><h3>Keep a copy of your workshop</h3><p>Saved jobs, recorded payments and the workshop details. Unconfirmed cards are excluded.</p></div><button className="outline-button" onClick={onExport} disabled={busy}><Icon name="download" size={17}/>Download backup</button></div>
    <form className="restore-form" onSubmit={restore}>
      <h3>Restore a saved backup</h3><p className="modal-intro">Review the file before replacing the records in this workshop.</p>
      <label className="form-label">BoloKaam backup (.json, up to 2 MB)<input type="file" accept=".json,application/json" aria-label="Choose workshop backup" onChange={read} disabled={busy}/></label>
      {reading&&<p>Reading the backup…</p>}
      {preview&&<><div className="backup-preview"><strong>{preview.jobs} saved jobs</strong><span>{preview.payments} additional payments · {money(preview.outstanding)} outstanding</span>{preview.samples>0&&<small>{preview.samples} fictional sample jobs</small>}</div>
        <p className="restore-warning"><Icon name="info" size={18}/>This will replace {state.jobs.length} current jobs and discard the current unconfirmed card. Download a backup first if you need to keep them.</p>
        <label className="form-label">Type RESTORE to confirm replacement<input autoComplete="off" value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="RESTORE"/></label>
        <button className="primary-button full" disabled={busy||confirm!=='RESTORE'}>Restore reviewed backup</button>
      </>}
      {error&&<p className="form-error" role="alert">{error}</p>}
    </form>
  </Modal>;
}

export function SettingsDialog({profile,inputLanguage,replyLanguage,onInputLanguage,onReplyLanguage,onSave,onClose,busy}){
  const [value,setValue]=useState({...DEFAULT_PROFILE,...profile});const [error,setError]=useState('');
  async function submit(e){e.preventDefault();setError('');try{await onSave(validateProfile(value));}catch(e){setError(e.message);}}
  return <Modal title="Your workshop, your language" onClose={onClose} wide>
    <div className="settings-columns"><form onSubmit={submit} className="dialog-form"><h3>Details on your job cards</h3>
      <label className="form-label">Workshop name<input required maxLength={60} value={value.name} onChange={e=>setValue(v=>({...v,name:e.target.value}))}/></label>
      <label className="form-label">City (optional)<input maxLength={80} value={value.city} onChange={e=>setValue(v=>({...v,city:e.target.value}))}/></label>
      <label className="form-label">Workshop contact (optional)<input type="tel" maxLength={20} placeholder="+91 mobile number" value={value.contact} onChange={e=>setValue(v=>({...v,contact:e.target.value}))}/></label>
      <p className="help-note">These details appear on the repair cards you choose to copy or print.</p>
      {error&&<p role="alert" className="form-error">{error}</p>}<button className="primary-button full" disabled={busy}>Save workshop details</button>
    </form><div className="dialog-form"><h3>Speaking & read-back</h3>
      <label className="form-label">Microphone language<select value={inputLanguage} onChange={e=>onInputLanguage(e.target.value)}><option value="en-IN">English · India</option><option value="hi-IN">Hindi / Hinglish · हिन्दी</option></select></label>
      <label className="form-label">Reply language<select value={replyLanguage} onChange={e=>onReplyLanguage(e.target.value)}><option value="en">English</option><option value="hi">हिन्दी · Hindi</option></select></label>
      <p className="help-note">For Wispr Flow, also select your language in Flow. Hindi spoken replies need a Hindi device voice. The text reply remains available.</p>
      <div className="language-note"><Mark small/><p>बोलो, जाँचो, फिर सेव करो।<br/>Speak, review, then confirm.</p></div>
    </div></div>
  </Modal>;
}

export function SystemDialog({store,onClose,onTest}){
  const [permission,setPermission]=useState('Not checked'),[voices,setVoices]=useState([]);
  useEffect(()=>{
    let active=true;const refresh=()=>setVoices(window.speechSynthesis?.getVoices()??[]);
    refresh();window.speechSynthesis?.addEventListener('voiceschanged',refresh);
    navigator.permissions?.query({name:'microphone'}).then(value=>{if(active)setPermission(value.state==='granted'?'Allowed':value.state==='denied'?'Blocked in browser':'Ask when you start the mic');}).catch(()=>{});
    return()=>{active=false;window.speechSynthesis?.removeEventListener('voiceschanged',refresh);};
  },[]);
  const recognition=Boolean(window.SpeechRecognition||window.webkitSpeechRecognition);
  const rows=[['Browser microphone',recognition?'Available':'Use Flow or Chrome',recognition],
    ['Microphone permission',permission,permission==='Allowed'],
    ['Secure page',window.isSecureContext?'Ready':'Microphone needs localhost or HTTPS',window.isSecureContext],
    ['Hindi read-back',voices.some(v=>v.lang.startsWith('hi'))?'Hindi voice installed':'Hindi text available; voice not installed',voices.some(v=>v.lang.startsWith('hi'))],
    ['Workshop storage',store?store.kind==='practice'?'Isolated practice workshop':store.kind==='mongodb'?'MongoDB connected':store.kind==='file'?'Local workshop file':'This browser':'Not connected',Boolean(store)],
    ['Network',navigator.onLine?'Online':'Offline: browser speech may be unavailable',navigator.onLine]];
  return <Modal title="Check before you speak" onClose={onClose} wide><p className="modal-intro">Browser support does not measure recognition accuracy. A short spoken trial checks your actual microphone and language.</p>
    <div className="system-checks">{rows.map(([label,value,ready])=><div key={label}><Icon name={ready?'check':'info'} size={18}/><span>{label}</span><strong>{value}</strong></div>)}</div>
    <p className="help-note">BoloKaam keeps received text, not audio recordings. Browser speech and Flow use their own recognition services.</p>
    <button className="primary-button full" onClick={onTest} disabled={!store}>Try a spoken instruction</button>
  </Modal>;
}
