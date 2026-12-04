import React,{useCallback,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {emptyWorkshop,missingFields,draftTotals,draftResponse} from '../shared/workshop.mjs';
import {money,todayISO} from '../shared/language.mjs';
import {ledgerTotals,workshopSummary,receiptText} from '../shared/ledger.mjs';
import {createBackup} from '../shared/backup.mjs';
import {chooseStore} from './persistence.mjs';
import {speechSupport,startRecognition,speak,stopSpeaking} from './voice.mjs';
import {Icon,Mark,Modal,Stat} from './ui.jsx';
import {VoicePanel,DraftCard,JobsView,JobDetail,MoneyView,ActivityView} from './components.jsx';
import {EditDialog,PaymentDialog,BackupDialog,SettingsDialog,SystemDialog} from './dialogs.jsx';
import './style.css';
import './finale.css';

const practice=new URLSearchParams(window.location.search).get('practice')==='1';
const preferencePrefix=practice?'bk-finale:practice:':'bk-finale:workshop:';
const preference=(key,fallback)=>{try{return localStorage.getItem(preferencePrefix+key)??fallback;}catch{return fallback;}};
const savePreference=(key,value)=>{try{localStorage.setItem(preferencePrefix+key,value);}catch{}};
const freshResult={message:'Tell me about a repair. I’ll ask for anything missing and read the card back before saving.',
  hindi:'काम का विवरण बताइए। कुछ छूटा तो पूछूँगा, और सेव करने से पहले पूरा कार्ड पढ़ूँगा।',level:'info'};

function App(){
  const [state,setState]=useState(emptyWorkshop),[store,setStore]=useState(null),[booting,setBooting]=useState(true);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[result,setResult]=useState(freshResult);
  const [text,setText]=useState(()=>preference('unfinished','')),[busy,setBusy]=useState(false);
  const [listening,setListening]=useState(false),[speaking,setSpeaking]=useState(false),[speechReview,setSpeechReview]=useState(false);
  const [inputLanguage,setInputLanguage]=useState(()=>preference('input-language','en-IN'));
  const [replyLanguage,setReplyLanguage]=useState(()=>preference('reply-language','en'));
  const [audio,setAudio]=useState(()=>preference('audio','on')!=='off'),[flowMode,setFlowMode]=useState(false);
  const [nav,setNav]=useState('workshop'),[filter,setFilter]=useState('All jobs'),[search,setSearch]=useState('');
  const [view,setView]=useState('list'),[query,setQuery]=useState(null),[modal,setModal]=useState(null);
  const [detailId,setDetailId]=useState(null),[paymentCollect,setPaymentCollect]=useState(false),[retry,setRetry]=useState(null);
  const stateRef=useRef(state),storeRef=useRef(store),busyRef=useRef(false),recognitionRef=useRef(null);
  const textarea=useRef(null),flowTimer=useRef(null),micTimer=useRef(null),sendRef=useRef(null),bootRef=useRef(false);
  stateRef.current=state;storeRef.current=store;
  const support=speechSupport(),today=todayISO();
  const announce=useCallback(response=>{
    stopSpeaking();setSpeaking(false);
    if(!audio)return;
    const phrase=replyLanguage==='hi'?response.hindi??response.message:response.message;
    setSpeaking(true);
    if(!speak(phrase,replyLanguage,()=>setSpeaking(false))){
      setSpeaking(false);
      if(replyLanguage==='hi')setNotice('Hindi text is available. Install a Hindi device voice for spoken Hindi read-back.');
    }
  },[audio,replyLanguage]);
  const accept=useCallback(outcome=>{
    stateRef.current=outcome.state;setState(outcome.state);setResult(outcome.result);setRetry(null);
    if(outcome.result.view){setQuery(outcome.result.level==='saved'?null:outcome.result.view);setFilter('All jobs');setSearch('');}
    if(outcome.result.committedJobId)setDetailId(outcome.result.committedJobId);
    announce(outcome.result);
  },[announce]);
  function adoptConflict(latest){
    stateRef.current=latest;setState(latest);setRetry(null);setQuery(null);
    setResult(latest.draft?draftResponse(latest.draft):{message:'The workshop changed. Review the latest saved record before trying again.',level:'info'});
  }
  const boot=useCallback(async()=>{
    if(bootRef.current)return;bootRef.current=true;setBooting(true);setError('');
    try{
      const next=await chooseStore();let loaded=await next.read();
      if(practice&&!loaded.jobs.length&&!loaded.draft&&!loaded.events.length){
        const seeded=await next.turn({text:'load sample jobs',source:'example',requestId:crypto.randomUUID(),expectedRevision:loaded.revision});
        loaded=seeded.state;
      }
      storeRef.current=next;stateRef.current=loaded;setStore(next);setState(loaded);
      setResult(loaded.draft?draftResponse(loaded.draft):freshResult);
    }catch(e){setError(e.message);}finally{setBooting(false);bootRef.current=false;}
  },[]);
  useEffect(()=>{boot();return()=>{recognitionRef.current?.abort();stopSpeaking();clearTimeout(flowTimer.current);clearTimeout(micTimer.current);};},[boot]);
  useEffect(()=>savePreference('unfinished',text),[text]);
  useEffect(()=>savePreference('input-language',inputLanguage),[inputLanguage]);
  useEffect(()=>savePreference('reply-language',replyLanguage),[replyLanguage]);
  useEffect(()=>savePreference('audio',audio?'on':'off'),[audio]);
  useEffect(()=>{
    const refresh=async()=>{
      if(!storeRef.current||busyRef.current)return;
      try{const latest=await storeRef.current.read();if(latest.revision!==stateRef.current.revision){
        stateRef.current=latest;setState(latest);setRetry(null);setQuery(null);
        setResult(latest.draft?draftResponse(latest.draft):{message:'Workshop refreshed. Review the latest details before making a change.',level:'info'});
      }}catch{}
    };
    window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);
  },[]);

  async function send(utterance=text,source='typed',previousRequest=null){
    if(busyRef.current||!utterance.trim())return false;
    const currentStore=storeRef.current;
    if(!currentStore){setError('Open the workshop first. Your words are kept.');return false;}
    clearTimeout(flowTimer.current);stopSpeaking();setSpeaking(false);setError('');setNotice('');
    const current=stateRef.current;
    const request=previousRequest??{text:utterance.trim(),source,requestId:crypto.randomUUID(),expectedRevision:current.revision,
      draftId:current.draft?.id,draftVersion:current.draft?.version};
    busyRef.current=true;setBusy(true);
    try{const outcome=await currentStore.turn(request);accept(outcome);setText('');setSpeechReview(false);return true;}
    catch(e){
      if(e.state)adoptConflict(e.state);else setRetry(request);
      setError(e.name==='AbortError'?'The save response did not arrive. Retry this request safely to check its receipt.':e.message);
      setText(utterance);return false;
    }finally{busyRef.current=false;setBusy(false);}
  }
  sendRef.current=send;
  function startMic(){
    if(listening){recognitionRef.current?.stop();return;}
    if(busyRef.current||booting||!storeRef.current)return;
    clearTimeout(flowTimer.current);stopSpeaking();setSpeaking(false);setError('');setSpeechReview(false);
    recognitionRef.current=startRecognition({language:inputLanguage,
      onStart:()=>{setListening(true);micTimer.current=setTimeout(()=>recognitionRef.current?.stop(),30000);},
      onPartial:setText,
      onText:(phrase,metadata)=>{
        if(metadata.needsReview){setText(phrase);setSpeechReview(true);textarea.current?.focus();}
        else sendRef.current(phrase,'microphone');
      },
      onError:message=>{setError(message);setListening(false);clearTimeout(micTimer.current);},
      onEnd:()=>{setListening(false);clearTimeout(micTimer.current);}});
  }
  function changeText(e){
    const value=e.target.value;setText(value);clearTimeout(flowTimer.current);
    if(flowMode&&!speechReview&&value.trim()&&!busyRef.current&&!speaking&&!listening)
      flowTimer.current=setTimeout(()=>sendRef.current(value,'flow'),1800);
  }
  async function mutate(method,value,request){
    if(busyRef.current)throw new Error('Wait for the current change to finish.');
    if(!storeRef.current)throw new Error('Open the workshop first.');
    busyRef.current=true;setBusy(true);setError('');
    try{
      const outcome=await storeRef.current[method](value,request);accept(outcome);setModal(null);setQuery(null);setDetailId(null);
      return outcome;
    }catch(e){
      if(e.state)adoptConflict(e.state);
      throw e;
    }finally{busyRef.current=false;setBusy(false);}
  }
  function exportData(){
    const data=createBackup(stateRef.current),link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    link.download='BoloKaam-'+(practice?'Practice-':'')+today+'.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    setNotice('Backup downloaded. It includes your saved jobs and recorded payments.');
  }
  function focusWorkspace(){setNav('workshop');setTimeout(()=>textarea.current?.focus(),0);}
  function newRepair(){setQuery(null);focusWorkspace();if(stateRef.current.draft)setNotice('Your current card is kept. Confirm it or cancel it before starting another repair.');else setDetailId(null);}
  function openJob(job){
    if(!job)return;
    if(stateRef.current.pendingChoice){focusWorkspace();send(job.id,'button');}
    else{setDetailId(job.id);setModal('job');}
  }
  async function jobCommand(command,edit=false){
    setModal(null);focusWorkspace();const ok=await send(command,'button');
    if(ok&&edit&&stateRef.current.draft)setModal('edit');
  }
  async function copyReceipt(job){
    try{await navigator.clipboard.writeText(receiptText(job,stateRef.current.profile));setNotice('Repair card copied. You can paste it into the customer’s message.');setModal(null);}
    catch{setError('Clipboard access is unavailable. Use Print card to save a copy.');}
  }
  async function resetPractice(){
    if(!practice||!storeRef.current?.resetPractice)return;
    busyRef.current=true;setBusy(true);
    try{
      const cleared=await storeRef.current.resetPractice();
      const seeded=await storeRef.current.turn({text:'load sample jobs',source:'example',requestId:crypto.randomUUID(),expectedRevision:cleared.revision});
      stateRef.current=seeded.state;setState(seeded.state);setResult(freshResult);setText('');setQuery(null);setDetailId(null);setModal(null);setRetry(null);setNotice('Practice workshop reset. Your real workshop is separate.');
    }catch(e){setError(e.message);}finally{busyRef.current=false;setBusy(false);}
  }
  const draft=state.draft,t=draft?draftTotals(draft):null;
  const complete=Boolean(draft&&!missingFields(draft).length&&!Object.keys(draft.issues).length&&t.balance>=0);
  const selected=state.jobs.find(j=>j.id===detailId),draftJob=state.jobs.find(j=>j.id===draft?.jobId);
  const summary=workshopSummary(state),blocked=busy||booting||listening;
  const filtered=state.jobs.filter(job=>
    (query===null||query.includes(job.id))&&[job.customer,job.appliance,job.id,job.complaint].join(' ').toLowerCase().includes(search.toLowerCase())
    &&(filter!=='Due today'||job.pickupDate===today&&job.status!=='Collected')
    &&(filter!=='Ready'||job.status==='Ready')
    &&(filter!=='Overdue'||job.pickupDate<today&&job.status!=='Collected')
    &&(filter!=='Unpaid'||ledgerTotals(job).balance>0)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  const date=new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Kolkata'}).format(new Date());
  const statusText=booting?'Opening your workshop':busy?'Checking the details':listening?'Listening to you':speaking?'Reading it back':draft?(complete?'Ready for your confirmation':'One detail at a time'):'Ready when you are';
  const titles={workshop:'Your workshop, in your words.',jobs:'A place for every repair.',money:'Know what came in. Know what’s due.',activity:'Every word. Every change.'};
  const subtitles={workshop:'Speak the details. Check the card. Get back to your craft.',jobs:'Find the job, check the promise, keep things moving.',money:'A clear record of received money and outstanding balances.',activity:'The received words and the actions they led to.'};
  const navItems=[['workshop','grid','Workshop'],['jobs','jobs','Jobs'],['money','rupee','Money'],['activity','clock','Activity']];
  function jobList(){return <JobsView jobs={filtered} total={state.jobs.length} query={query} filter={filter} search={search} view={view}
    onFilter={value=>{setFilter(value);setQuery(null);}} onSearch={value=>{setSearch(value);setQuery(null);}} onView={setView}
    onOpen={openJob} onNew={newRepair} onClear={()=>{setQuery(null);setSearch('');setFilter('All jobs');}} busy={blocked}/>;}
  return <div className="app-shell">
    <aside className="sidebar"><a className="brand" href={practice?'?practice=1':'?'} onClick={e=>{e.preventDefault();setNav('workshop');}} aria-label="BoloKaam home"><Mark/><span>BoloKaam<small>बोलो, काम याद रहेगा।</small></span></a>
      <div className="workspace-label">{practice?'PRACTICE WORKSHOP':'YOUR WORKSPACE'}</div>
      <nav aria-label="Main navigation">{navItems.map(([key,icon,label])=><button key={key} title={label} aria-label={label} aria-current={nav===key?'page':undefined} className={'nav-item '+(nav===key?'active':'')} onClick={()=>setNav(key)}><Icon name={icon}/><span className="nav-text">{label}</span>{key==='jobs'&&<span className="nav-count">{state.jobs.length}</span>}</button>)}</nav>
      <div className="sidebar-note"><div className="note-icon"><Icon name="wrench" size={23}/></div><h3>Made for busy hands.</h3><p>A little less writing.<br/>A little more doing.</p><span>आपकी भाषा, आपका काम।</span></div>
      <div className="sidebar-bottom"><button className="nav-item" title="Backup and restore" onClick={()=>setModal('backup')} disabled={!store}><Icon name="restore"/><span className="nav-text">Backup & restore</span></button><button className="nav-item" title="How it works" onClick={()=>setModal('about')}><Icon name="info"/><span className="nav-text">How it works</span></button>
        <button className="shop-profile" title="Workshop settings" onClick={()=>setModal('settings')}><span className="avatar"><Icon name="wrench" size={19}/></span><div>{state.profile?.name??'Your repair workshop'}<small>{practice?'Fictional practice records':state.profile?.city||'Workshop settings'}</small></div></button></div>
    </aside>
    <div className="main-shell"><header className="topbar"><div className="breadcrumbs">{practice?'Practice':'My workshop'}<span>/</span><strong>{nav==='workshop'?'Overview':navItems.find(x=>x[0]===nav)?.[2]}</strong></div><div className="top-actions">
      <button className="ready-button" title="Check microphone and storage" onClick={()=>setModal('system')}><span className={'status-indicator '+(store?'live':'')}/><span>{store?'Ready to work':'Connecting'}</span></button>
      <button className="language-button" onClick={()=>setModal('settings')}><Icon name="globe" size={17}/>{inputLanguage==='hi-IN'?'हिन्दी + English':'English + हिन्दी'}</button>
      <button className="icon-button sound-toggle" aria-label={audio?'Mute spoken replies':'Enable spoken replies'} onClick={()=>{setAudio(!audio);stopSpeaking();setSpeaking(false);}}><Icon name={audio?'volume':'mute'}/></button>
      <button className="icon-button mobile-backup" aria-label="Backup and restore" onClick={()=>setModal('backup')} disabled={!store}><Icon name="restore"/></button>
    </div></header>
    <main>
      {practice&&<div className="practice-banner"><span className="practice-symbol"><Icon name="wrench" size={20}/></span><div><strong>Practice workshop</strong><p>Fictional jobs. Separate records. Try the full workflow without changing your workshop.</p></div><button className="text-button" disabled={blocked} onClick={()=>setModal('reset')}>Reset practice</button><a className="outline-button" href="?">My workshop</a></div>}
      <section className="page-heading"><div><p className="eyebrow">{date}</p><h1>{titles[nav]}</h1><p className="subtitle">{subtitles[nav]}</p></div><div className="workshop-stamp"><span>BUILT FOR</span><strong>busy hands<span>✦</span></strong></div></section>
      {error&&<div className="error-banner" role="alert"><Icon name="info"/><span>{error}</span>{retry?<button disabled={busy} onClick={()=>send(retry.text,retry.source,retry)}>Retry safely</button>:!store?<button onClick={boot}>Reconnect</button>:<button className="icon-button" aria-label="Dismiss error" onClick={()=>setError('')}><Icon name="close" size={17}/></button>}</div>}
      {notice&&<div className="notice-banner" role="status"><Icon name="check" size={18}/><span>{notice}</span><button className="icon-button" aria-label="Dismiss notice" onClick={()=>setNotice('')}><Icon name="close" size={17}/></button></div>}
      {nav==='workshop'&&<>
        <section className="stats workshop-stats" aria-label="Workshop summary"><Stat icon="jobs" color="green" label="Active repairs" value={summary.active} note="Jobs in your care"/><Stat icon="clock" color="orange" label="Due today" value={summary.dueToday} note={summary.overdue?summary.overdue+' also overdue':'Keep your pickup promises'}/><Stat icon="check" color="green" label="Ready for pickup" value={summary.ready} note="Ready to go home"/><Stat icon="rupee" color="purple" label={practice?'Practice balance':'Outstanding balance'} value={money(summary.outstanding)} note="Includes collected jobs on credit"/></section>
        <div className="workbench"><VoicePanel draft={draft} complete={complete} listening={listening} speaking={speaking} busy={busy} booting={booting} store={store} support={support} text={text} textarea={textarea} inputLanguage={inputLanguage} flowMode={flowMode} speechReview={speechReview} result={result} replyLanguage={replyLanguage} statusText={statusText}
          onMic={startMic} onText={changeText} onSend={()=>send(text,speechReview?'microphone':flowMode?'flow':'typed')} onFlow={value=>{clearTimeout(flowTimer.current);setFlowMode(value);textarea.current?.focus();}} onExamples={()=>setModal('examples')} onSettings={()=>setModal('settings')} onRead={()=>announce(result)} onQuick={phrase=>send(phrase,'button')}/>
        <DraftCard draft={draft} job={selected} complete={complete} busy={blocked} onConfirm={()=>send(draft?.kind==='payment'?'confirm payment':'confirm this card','button')} onCancel={()=>send('cancel draft','button')} onEdit={()=>setModal(draft?.kind==='payment'?'payment':'edit')} onRead={()=>draft&&announce(draftResponse(draft))} onOpen={openJob} onNew={newRepair}
          onSettle={()=>{if(draftJob)send('Record payment '+ledgerTotals(draftJob).balance/100+' rupees for '+draftJob.id+' and mark collected','button');}}
          onCredit={()=>send('Collect with unpaid balance on credit','button')}/></div>
        {state.pendingChoice&&<div className="choice-note"><Icon name="info" size={18}/>More than one job matches. Say or open the job ID before changing anything.</div>}
        {jobList()}
      </>}
      {nav==='jobs'&&jobList()}
      {nav==='money'&&<MoneyView state={state} onOpen={openJob}/>}
      {nav==='activity'&&<ActivityView events={state.events}/>}
      <footer className="page-footer"><span><Mark small/>Less paperwork. More repair work.</span><button className="text-button" onClick={()=>setModal('about')}>How BoloKaam works<Icon name="info" size={16}/></button></footer>
    </main></div>
    {modal==='edit'&&draft&&draft.kind!=='payment'&&<EditDialog draft={draft} busy={busy} onClose={()=>setModal(null)} onSubmit={async command=>{if(await send(command,'button'))setModal(null);}}/>}
    {modal==='payment'&&(draft?.kind==='payment'?draftJob:selected)&&<PaymentDialog job={draft?.kind==='payment'?draftJob:selected} draft={draft?.kind==='payment'?draft:null} collect={paymentCollect} busy={busy} onClose={()=>setModal(null)} onSubmit={async command=>{focusWorkspace();if(await send(command,'button'))setModal(null);}}/>}
    {modal==='settings'&&<SettingsDialog profile={state.profile} inputLanguage={inputLanguage} replyLanguage={replyLanguage} onInputLanguage={setInputLanguage} onReplyLanguage={setReplyLanguage} busy={busy||!store} onClose={()=>setModal(null)} onSave={profile=>mutate('profile',profile,{requestId:crypto.randomUUID(),expectedRevision:stateRef.current.revision})}/>}
    {modal==='backup'&&<BackupDialog state={state} busy={busy} onClose={()=>setModal(null)} onExport={exportData} onRestore={(backup,request)=>mutate('restore',backup,request)}/>}
    {modal==='system'&&<SystemDialog store={store} onClose={()=>setModal(null)} onTest={()=>{setModal(null);focusWorkspace();setTimeout(startMic,50);}}/>}
    {modal==='job'&&selected&&<Modal title={'Repair '+selected.id} onClose={()=>setModal(null)} wide><JobDetail job={selected} profile={state.profile}/><div className="detail-actions">
      <button className="outline-button" onClick={()=>window.print()}><Icon name="print" size={17}/>Print card</button><button className="outline-button" onClick={()=>copyReceipt(selected)}><Icon name="copy" size={17}/>Copy card</button>
      <button className="outline-button" disabled={blocked||Boolean(draft)} onClick={()=>jobCommand('Change job '+selected.id,true)}><Icon name="edit" size={17}/>Edit repair</button>
      {ledgerTotals(selected).balance>0&&<button className="outline-button" disabled={blocked||Boolean(draft)} onClick={()=>{setPaymentCollect(false);setModal('payment');}}><Icon name="rupee" size={17}/>Record payment</button>}
      {selected.status!=='Collected'&&<button className="primary-button" disabled={blocked||Boolean(draft)} onClick={()=>jobCommand('Mark '+selected.id+' '+(selected.status==='Ready'?'collected':'ready'))}>{selected.status==='Ready'?'Review collection':'Mark ready'}</button>}
    </div>{draft&&<p className="help-note">Finish or cancel the current unconfirmed card before changing a saved repair.</p>}</Modal>}
    {modal==='reset'&&<Modal title="Reset the practice workshop?" onClose={()=>setModal(null)}><p>This replaces only the fictional practice jobs, payments and unfinished card with the three starting examples.</p><div className="detail-actions"><button className="outline-button" onClick={()=>setModal(null)}>Keep practice</button><button className="primary-button" onClick={resetPractice} disabled={busy}>Reset practice records</button></div></Modal>}
    {modal==='examples'&&<Modal title="A few words to get started" onClose={()=>setModal(null)} wide><p className="modal-intro">Read an example with the mic or Flow, or load the text into the composer and send it. Example text is not a voice recording.</p>
      {[
        ['New repair · English','Create a mixer repair for Aditya motor is not running parts 1200 rupees labour 200 rupees advance received 300 rupees pickup tomorrow'],
        ['New repair · हिन्दी','सीमा का मिक्सर, मोटर नहीं चल रही। पार्ट्स बारह सौ रुपये, मजदूरी दो सौ रुपये, एडवांस तीन सौ रुपये, पिकअप कल'],
        ['Correct before saving','Change parts to 1000; labour stays the same.'],
        ['Received money','Record payment 500 rupees for '+(state.jobs[0]?.id??'BK-1001')+' cash'],
        ['Find your work','Which repairs are due today?'],
        ['Daily money record','Today’s report']
      ].map(([label,phrase])=><div className="example-item" key={label}><span>{label}</span><p>{phrase}</p><button className="text-button" onClick={()=>{clearTimeout(flowTimer.current);setText(phrase);setModal(null);focusWorkspace();}}>Use example text<Icon name="plus" size={16}/></button></div>)}
      {!practice&&<a className="outline-button full" href="?practice=1">Explore the separate practice workshop</a>}
    </Modal>}
    {modal==='about'&&<Modal title="A job card you can talk to" onClose={()=>setModal(null)} wide><div className="about-lead"><Mark/><p>Speak, clarify, review, confirm. Keep the repair and its money record together.</p></div>
      <h3>Say it. Check it. Then save it.</h3><p>BoloKaam supports repair intake, corrections, pickup queries, ready and collected status, and money you received. It uses a focused English/Hindi grammar. Check names, amounts and dates on every read-back.</p>
      <h3>Your voice, your choice</h3><p>Use the microphone or dictate with Wispr Flow in the text box. Browser speech and Flow use their own recognition services. BoloKaam stores received text and changes, without recording audio.</p>
      <h3>Your workshop records</h3><p>{practice?'This practice workshop is stored separately in this browser. All starter jobs are fictional.':store?.kind==='browser'?'Records stay in this browser and do not sync across devices.':store?.kind==='mongodb'?'Records are stored in MongoDB. Your browser session identifies this workshop.':'Records are stored on your local server. Your browser session identifies this workshop.'} Download a backup before clearing browser data or changing computers. This single-workshop pilot has no accounts or team sync yet.</p>
      <h3>Clear about the money</h3><p>Payments are manual records of money you say you received. Collection does not settle a balance. These repair cards are estimates, without bank verification or tax-invoice features.</p>
      <h3>Keep going after an interruption</h3><p>Unconfirmed cards are kept. If a save response is interrupted, retrying the same request checks its receipt. Browser speech may need an internet connection; the text workflow runs without model keys.</p>
      <div className="detail-actions"><a className="outline-button" href={practice?'?':'?practice=1'}>{practice?'My workshop':'Open practice workshop'}</a><button className="primary-button" onClick={()=>setModal(null)}>Back to the workshop</button></div>
    </Modal>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
