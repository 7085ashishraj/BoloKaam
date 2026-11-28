import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { emptyWorkshop, missingFields, totals, readback, draftResponse, FIELD_NAMES } from '../shared/workshop.mjs';
import { money, dateLabel, todayISO } from '../shared/language.mjs';
import { chooseStore } from './persistence.mjs';
import { speechSupport, startRecognition, speak, stopSpeaking } from './voice.mjs';
import './style.css';

function Icon({ name, size = 20, ...props }) {
  const paths = {
    mic: <><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    jobs: <><rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V2h6v2M9 10h6m-6 5h6"/></>,
    check: <path d="m5 12 4 4L19 6"/>, clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    volume: <><path d="m11 5-6 4H2v6h3l6 4V5Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></>,
    mute: <><path d="m11 5-6 4H2v6h3l6 4V5Zm5 4 6 6m0-6-6 6"/></>,
    plus: <path d="M12 5v14M5 12h14"/>, close: <path d="m6 6 12 12M18 6 6 18"/>,
    edit: <><path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-4-4L5 15l-1 5Z"/></>,
    search: <><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></>,
    replay: <><path d="M3 11a9 9 0 1 1 2 7M3 5v6h6"/></>,
    chevron: <path d="m9 5 7 7-7 7"/>, send: <><path d="m3 3 19 9-19 9 4-9-4-9Zm4 9h15"/></>,
    wrench: <path d="M14 6a5 5 0 0 0-6 6L2 18a3 3 0 0 0 4 4l6-6a5 5 0 0 0 6-6l-4 3-3-3 3-4Z"/>,
    rupee: <path d="M6 3h13M6 7h13M8 3c8 0 8 9 0 9H6l10 9"/>,
    print: <><path d="M7 8V2h10v6M7 17H3V8h18v9h-4M7 14h10v8H7zM17 11h1"/></>,
    globe: <><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></>,
    spark: <><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name] ?? paths.info}</svg>;
}
function Mark({ small = false }) {
  return <span className={`brand-mark ${small ? 'small' : ''}`} aria-hidden="true"><i/><i/><i/><i/></span>;
}
function Badge({ status }) { return <span className={`job-badge ${status.toLowerCase()}`}><span/>{status}</span>; }
function Modal({ title, children, onClose, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    ref.current?.showModal();
    return () => { before?.focus?.(); };
  }, []);
  return <dialog ref={ref} className={`modal ${wide ? 'wide' : ''}`} onCancel={onClose} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="modal-heading"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><Icon name="close"/></button></div>{children}
  </dialog>;
}
const EXAMPLE = 'Create a mixer repair for Seema. Motor is not running. Parts 1200 rupees, labour 200 rupees, advance received 300 rupees, pickup 30 November 2026.';
const HINDI_EXAMPLE = 'सीमा का मिक्सर, मोटर नहीं चल रही। पार्ट्स बारह सौ रुपये, मजदूरी दो सौ रुपये, एडवांस तीन सौ रुपये, पिकअप 30 नवंबर 2026';
const freshResult = { message: 'Tell me about a repair. I’ll ask for anything missing and read the card back before saving.', hindi: 'काम का विवरण बताइए। कुछ छूटा तो पूछूँगा, और सेव करने से पहले पूरा कार्ड पढ़ूँगा।', level: 'info' };

function App() {
  const [state, setState] = useState(emptyWorkshop);
  const [store, setStore] = useState(null);
  const [booting, setBooting] = useState(true);
  const [error, setError] = useState('');
  const [result, setResult] = useState(freshResult);
  const [text, setText] = useState(() => localStorage.getItem('bk-unfinished-text') ?? '');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [replyLanguage, setReplyLanguage] = useState(() => localStorage.getItem('bk-reply-language') ?? 'en');
  const [inputLanguage, setInputLanguage] = useState(() => localStorage.getItem('bk-input-language') ?? 'en-IN');
  const [audio, setAudio] = useState(() => localStorage.getItem('bk-audio') !== 'off');
  const [flowMode, setFlowMode] = useState(false);
  const [nav, setNav] = useState('workshop');
  const [filter, setFilter] = useState('All jobs');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [retry, setRetry] = useState(null);
  const [voiceFailures, setVoiceFailures] = useState(0);
  const stateRef = useRef(state), storeRef = useRef(store), busyRef = useRef(false), recognitionRef = useRef(null);
  const textarea = useRef(null), flowTimer = useRef(null), sendRef = useRef(null), micTimer = useRef(null);
  const support = speechSupport();
  const today = todayISO();
  stateRef.current = state; storeRef.current = store;

  const announce = useCallback((response) => {
    stopSpeaking(); setSpeaking(false);
    if (!audio) return;
    const phrase = replyLanguage === 'hi' ? response.hindi ?? response.message : response.message;
    setSpeaking(true);
    const started = speak(phrase, replyLanguage, () => setSpeaking(false));
    if (!started) { setSpeaking(false); if (replyLanguage === 'hi') setError('A Hindi voice is not installed on this device. The Hindi reply is shown below; choose English for spoken read-back.'); }
  }, [audio, replyLanguage]);
  const boot = useCallback(async () => {
    setBooting(true); setError('');
    try {
      const next = await chooseStore();
      const loaded = await next.read();
      setStore(next); setState(loaded);
      if (loaded.draft) setResult(draftResponse(loaded.draft));
    } catch (e) { setError(e.message); }
    finally { setBooting(false); }
  }, []);
  useEffect(() => { boot(); return () => { recognitionRef.current?.abort(); stopSpeaking(); clearTimeout(flowTimer.current); clearTimeout(micTimer.current); }; }, [boot]);
  useEffect(() => { localStorage.setItem('bk-unfinished-text', text); }, [text]);
  useEffect(() => { localStorage.setItem('bk-reply-language', replyLanguage); }, [replyLanguage]);
  useEffect(() => { localStorage.setItem('bk-input-language', inputLanguage); }, [inputLanguage]);
  useEffect(() => { localStorage.setItem('bk-audio', audio ? 'on' : 'off'); }, [audio]);
  useEffect(() => {
    const refresh = async () => {
      if (!storeRef.current || busyRef.current) return;
      try { const latest = await storeRef.current.read(); if (latest.revision !== stateRef.current.revision) { setState(latest); setResult({ message: 'Workshop refreshed. Review the current card before confirming.', hindi: 'वर्कशॉप अपडेट हुई है। कन्फर्म करने से पहले कार्ड जाँचिए।', level: 'info' }); } } catch {}
    };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  async function send(utterance = text, source = 'typed', previousRequest = null) {
    const currentStore = storeRef.current;
    if (busyRef.current || !utterance.trim()) return;
    if (!currentStore) { setError('Connect the workshop first. Your words are kept.'); return; }
    clearTimeout(flowTimer.current);
    stopSpeaking(); setSpeaking(false); setError('');
    const current = stateRef.current;
    const request = previousRequest ?? { text: utterance.trim(), source, requestId: crypto.randomUUID(), expectedRevision: current.revision,
      draftId: current.draft?.id, draftVersion: current.draft?.version };
    busyRef.current = true; setBusy(true);
    try {
      const outcome = await currentStore.turn(request);
      stateRef.current = outcome.state;
      setState(outcome.state); setResult(outcome.result); setText(''); setRetry(null);
      if (outcome.result.view) { setFilter('All jobs'); setSearch(''); }
      if (outcome.result.committedJobId) setDetailId(outcome.result.committedJobId);
      announce(outcome.result);
    } catch (e) {
      if (e.state) { stateRef.current = e.state; setState(e.state); setRetry(null); }
      else setRetry(request);
      setError(e.name === 'AbortError' ? 'The save response did not arrive. Retry the same request to check its receipt safely.' : e.message);
      setText(utterance);
    } finally { busyRef.current = false; setBusy(false); }
  }
  sendRef.current = send;
  function startMic() {
    if (listening) { recognitionRef.current?.stop(); return; }
    if (busyRef.current || booting || !store) return;
    clearTimeout(flowTimer.current); stopSpeaking(); setSpeaking(false); setError('');
    recognitionRef.current = startRecognition({ language: inputLanguage,
      onStart: () => { setListening(true); micTimer.current = setTimeout(() => recognitionRef.current?.stop(), 30000); },
      onPartial: setText,
      onText: phrase => { setVoiceFailures(0); sendRef.current(phrase, 'microphone'); },
      onError: message => { setError(message); setVoiceFailures(n => n + 1); setListening(false); clearTimeout(micTimer.current); },
      onEnd: () => { setListening(false); clearTimeout(micTimer.current); },
    });
  }
  function onTextChange(e) {
    const value = e.target.value; setText(value); clearTimeout(flowTimer.current);
    if (flowMode && value.trim() && !busyRef.current && !speaking) flowTimer.current = setTimeout(() => sendRef.current(value, 'flow'), 1400);
  }
  function exportData() {
    const data = { app: 'BoloKaam', exportedAt: new Date().toISOString(), note: 'Received transcripts are not raw audio. Sample jobs are fictional.', workshop: stateRef.current };
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    link.download = `BoloKaam-${today}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const active = state.jobs.filter(j => j.status !== 'Collected');
  const ready = active.filter(j => j.status === 'Ready');
  const expectedBalance = active.reduce((sum, j) => sum + totals(j).balance, 0);
  const draft = state.draft;
  const draftComplete = draft && !missingFields(draft).length && !Object.keys(draft.issues).length && totals(draft.fields).balance >= 0;
  const selected = state.jobs.find(j => j.id === detailId);
  const filtered = state.jobs.filter(j => {
    const match = `${j.customer} ${j.appliance} ${j.id} ${j.complaint}`.toLowerCase().includes(search.toLowerCase());
    return match && (filter !== 'Due today' || (j.pickupDate === today && j.status !== 'Collected'))
      && (filter !== 'Ready' || j.status === 'Ready')
      && (filter !== 'Overdue' || (j.pickupDate < today && j.status !== 'Collected'));
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const date = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date());
  const statusText = booting ? 'Opening your workshop' : busy ? 'Checking the details' : listening ? 'Listening to you' : speaking ? 'Reading it back' : draft ? (draftComplete ? 'Ready for your confirmation' : 'One detail at a time') : 'Ready when you are';

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); setNav('workshop'); }} aria-label="BoloKaam home"><Mark/><span>BoloKaam<small>बोलो, काम याद रहेगा।</small></span></a>
      <div className="workspace-label">YOUR WORKSPACE</div>
      <nav aria-label="Main navigation">
        <button className={nav === 'workshop' ? 'nav-item active' : 'nav-item'} onClick={() => setNav('workshop')}><Icon name="grid"/>Workshop</button>
        <button className={nav === 'jobs' ? 'nav-item active' : 'nav-item'} onClick={() => setNav('jobs')}><Icon name="jobs"/>All jobs<span className="nav-count">{state.jobs.length}</span></button>
        <button className={nav === 'activity' ? 'nav-item active' : 'nav-item'} onClick={() => setNav('activity')}><Icon name="clock"/>Activity</button>
      </nav>
      <div className="sidebar-note"><div className="note-icon"><Icon name="wrench" size={23}/></div><h3>Made for busy hands.</h3><p>A little less writing.<br/>A little more doing.</p><span>आपकी भाषा, आपका काम।</span></div>
      <div className="sidebar-bottom"><button className="nav-item" onClick={() => setModal('about')}><Icon name="info"/>How it works</button><button className="nav-item" onClick={exportData} disabled={booting || !store}><Icon name="download"/>Export workshop</button><div className="shop-profile"><span className="avatar"><Icon name="wrench" size={19}/></span><div>My repair shop<small>One shop. Every detail.</small></div></div></div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><div className="breadcrumbs">My workshop<span>/</span><strong>{nav === 'jobs' ? 'Jobs' : nav === 'activity' ? 'Activity' : 'Overview'}</strong></div><div className="top-actions"><button className="language-button" onClick={() => setModal('settings')}><Icon name="globe" size={17}/>{inputLanguage === 'hi-IN' ? 'हिन्दी + English' : 'English + हिन्दी'}<span className="mini-chevron">⌄</span></button><button className="icon-button sound-toggle" aria-label={audio ? 'Mute spoken replies' : 'Enable spoken replies'} onClick={() => { setAudio(!audio); stopSpeaking(); setSpeaking(false); }}><Icon name={audio ? 'volume' : 'mute'}/></button><span className="top-avatar">BK</span></div></header>
      <main>
        <section className="page-heading"><div><p className="eyebrow">{date}</p><h1>{nav === 'jobs' ? 'A place for every repair.' : nav === 'activity' ? 'Every word. Every change.' : <>Your workshop,<br className="mobile-break"/> in your words.</>}</h1><p className="subtitle">{nav === 'jobs' ? 'Find the job, check the promise, keep things moving.' : nav === 'activity' ? 'The received words and the actions they led to.' : 'Speak the details. Check the card. Get back to your craft.'}</p></div><div className="workshop-stamp"><span>BUILT FOR</span><strong>busy hands<span>✦</span></strong></div></section>
        {error && <div className="error-banner" role="alert"><Icon name="info"/><span>{error}</span>{retry ? <button onClick={() => send(retry.text, retry.source, retry)} disabled={busy}>Retry safely</button> : !store ? <button onClick={boot}>Reconnect</button> : <button className="icon-button" aria-label="Dismiss message" onClick={() => setError('')}><Icon name="close" size={17}/></button>}</div>}
        {nav === 'workshop' && <>
          <section className="stats" aria-label="Workshop summary"><Stat icon="jobs" color="green" label="Active repairs" value={active.length} note="Jobs in your care"/><Stat icon="check" color="orange" label="Ready for pickup" value={ready.length} note="Ready to go home"/><Stat icon="rupee" color="purple" label="Expected balance" value={money(expectedBalance)} note="Against recorded estimates"/></section>
          <div className="workbench">
            <section className={`voice-card ${listening ? 'is-listening' : ''}`} aria-label="Voice workspace">
              <div className="panel-heading"><div className="panel-label"><span className="tiny-wave">▥</span>VOICE WORKSPACE</div><button className="text-button" onClick={() => setModal('settings')}><Icon name="globe" size={16}/>Language</button></div>
              <h2>{draft ? (draftComplete ? 'Sound right? Make it official.' : 'Let’s fill in the details.') : 'Tell me about the next repair.'}</h2><p className="voice-subtitle">{draft ? 'You can change any detail before it becomes a saved job.' : 'A customer, an appliance, a few details. Just say it naturally.'}</p>
              <div className="microphone-stage"><div className="mic-orbit"/><button className={`mic-button ${listening ? 'listening' : ''}`} onClick={startMic} disabled={busy || booting || !store} aria-label={listening ? 'Finish speaking' : 'Start microphone dictation'}>{listening ? <span className="stop-square"/> : <Icon name="mic" size={37}/>}</button><div className={`voice-bars ${listening || speaking ? 'moving' : ''}`} aria-hidden="true">{[12,22,32,17,37,23,13].map((h, i) => <i key={i} style={{ '--bar-height': `${h}px`, '--delay': `${i * 90}ms` }}/>)}</div></div>
              <div className="mic-status" aria-live="polite"><span className={`status-indicator ${listening ? 'live' : ''}`}/>{statusText}</div>
              <p className="mic-hint">{listening ? 'Finish your phrase, then pause. Tap again to stop.' : support.recognition ? 'Tap the mic and speak, or dictate with Wispr Flow below.' : 'Use Wispr Flow in the box below, or open Chrome for the microphone.'}</p>
              <div className="composer"><label htmlFor="utterance">{listening ? 'What I’m hearing' : 'Your words'}</label><textarea ref={textarea} id="utterance" maxLength={1800} rows={3} value={text} onChange={onTextChange} placeholder={inputLanguage === 'hi-IN' ? '“सीमा का मिक्सर, पार्ट्स 1200, मजदूरी 200…”' : '“Create a mixer repair for Seema, parts 1200, labour 200…”'} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}/><button className="send-button" aria-label="Send repair instruction" onClick={() => send(text, flowMode ? 'flow' : 'typed')} disabled={!text.trim() || busy || listening || !store}><Icon name="send" size={19}/></button></div>
              <div className="composer-options"><label className="toggle-label"><input type="checkbox" checked={flowMode} onChange={e => { setFlowMode(e.target.checked); textarea.current?.focus(); }}/><span className="toggle"/>Flow auto-send</label><button className="text-button" onClick={() => setModal('examples')}>Try an example<Icon name="spark" size={15}/></button></div>
              {flowMode && <p className="flow-hint">Focus the box and dictate with Flow. Text sends after a short pause. Wait for read-back before confirming.</p>}
              {voiceFailures >= 2 && <p className="flow-hint">Having trouble being heard? Correct a detail on the card, or use the text box. Your draft is kept.</p>}
              <div className={`assistant-reply ${result.level === 'saved' ? 'success' : ''}`} aria-live="polite"><Mark small/><div><div className="reply-heading"><strong>BoloKaam</strong><button className="icon-button" aria-label="Read the latest reply aloud" onClick={() => announce(result)} disabled={!support.synthesis}><Icon name="volume" size={16}/></button></div><p lang={replyLanguage === 'hi' ? 'hi' : 'en'}>{replyLanguage === 'hi' ? result.hindi ?? result.message : result.message}</p></div></div>
            </section>
            <DraftCard draft={draft} complete={draftComplete} busy={busy || booting || listening} onConfirm={() => send('confirm this card', 'button')} onCancel={() => send('cancel draft', 'button')} onEdit={() => setModal('edit')} onRead={() => draft && announce(draftResponse(draft))}/>
          </div>
        </>}
        {nav !== 'activity' && <section className="jobs-section"><div className="section-title"><div><p className="eyebrow">KEEP THE PROMISE</p><h2>{nav === 'jobs' ? 'All repair jobs' : 'On your workbench'}</h2></div><button className="outline-button" onClick={() => { setNav('workshop'); textarea.current?.focus(); }}><Icon name="plus" size={17}/>New repair</button></div><div className="jobs-toolbar"><div className="filters" aria-label="Filter jobs">{['All jobs','Due today','Ready','Overdue'].map(label => <button key={label} className={filter === label ? 'selected' : ''} onClick={() => { setFilter(label); setResult(r => ({ ...r, view: undefined })); }}>{label}</button>)}</div><label className="search-box"><Icon name="search" size={17}/><input aria-label="Search jobs" placeholder="Name, appliance or job ID" value={search} onChange={e => { setSearch(e.target.value); setResult(r => ({ ...r, view: undefined })); }}/></label></div>
          {result.view?.length === 0 && <div className="query-note">Your voice query found no matching jobs. All workshop records remain below.</div>}
          {state.pendingChoice && <div className="choice-note"><Icon name="info" size={17}/>More than one job matches. Say or select the job ID before changing anything.</div>}
          {state.jobs.length === 0 ? <div className="empty-jobs"><div className="empty-icon"><Icon name="wrench" size={30}/></div><h3>Your first job starts with a few words.</h3><p>Create a repair above, or explore with clearly marked fictional sample jobs.</p><button className="outline-button" onClick={() => send('load sample jobs', 'example')} disabled={busy || !store}>Explore sample workshop</button></div> : <div className="table-scroll"><table className="jobs-table"><thead><tr><th>Customer & appliance</th><th>Pickup promise</th><th>Status</th><th>Expected balance</th><th><span className="sr-only">Open job</span></th></tr></thead><tbody>{filtered.map(job => <tr key={job.id} className={result.view?.includes(job.id) ? 'query-match' : ''}><td><div className="customer-cell"><span className={`customer-avatar hue-${job.id.slice(-1) % 4}`}>{job.customer.slice(0, 1)}</span><div><strong>{job.customer}</strong><span>{job.appliance}<i>·</i>{job.id}{job.isSample && <em>Sample</em>}</span></div></div></td><td><span className={job.pickupDate < today && job.status !== 'Collected' ? 'date-overdue' : ''}>{dateLabel(job.pickupDate)}</span><small>{job.pickupDate === today ? 'Today' : job.pickupDate < today && job.status !== 'Collected' ? 'Overdue' : 'Pickup date'}</small></td><td><Badge status={job.status}/></td><td className="balance-cell">{money(totals(job).balance)}</td><td><button className="icon-button open-job" aria-label={`Open ${job.id} for ${job.customer}`} onClick={() => { if (state.pendingChoice) send(job.id, 'button'); else { setDetailId(job.id); setModal('job'); } }}><Icon name="chevron" size={18}/></button></td></tr>)}</tbody></table>{filtered.length === 0 && <div className="no-results">No jobs match this filter. Try another name or view.</div>}</div>}
          {state.jobs.length > 0 && <div className="jobs-footer"><span>{filtered.length} of {state.jobs.length} jobs</span><span>Every amount is an estimate or a recorded advance.</span></div>}
        </section>}
        {nav === 'activity' && <section className="activity-section">{state.events.length === 0 ? <div className="empty-jobs"><Icon name="clock" size={32}/><h3>A clear trail starts here.</h3><p>Received instructions and their outcomes appear after your first turn.</p></div> : state.events.map(event => <article className="activity-item" key={event.id}><span className={`event-icon ${event.level}`}><Icon name={event.level === 'saved' ? 'check' : event.source === 'microphone' ? 'mic' : 'jobs'} size={18}/></span><div><div className="event-meta"><strong>{event.level === 'saved' ? `Saved ${event.committedJobId}` : event.level === 'clarify' ? 'Clarification requested' : 'Instruction received'}</strong><span>{event.source === 'microphone' ? 'Microphone' : event.source === 'flow' ? 'Flow composer' : event.source === 'example' ? 'Example text' : event.source === 'button' ? 'Button action' : 'Typed text'} · {new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(event.at))}</span></div><blockquote>{event.text}</blockquote><p>{event.reply}</p></div></article>)}</section>}
        <footer className="page-footer"><span><Mark small/>Less paperwork. More repair work.</span><button className="text-button" onClick={() => setModal('about')}>About this prototype<Icon name="info" size={15}/></button></footer>
      </main>
    </div>
    {modal === 'settings' && <Modal title="Make it sound like you" onClose={() => setModal(null)}><p className="modal-intro">Choose how you speak and how BoloKaam replies.</p><label className="form-label">Microphone language<select value={inputLanguage} onChange={e => setInputLanguage(e.target.value)}><option value="en-IN">English · India</option><option value="hi-IN">Hindi / Hinglish · हिन्दी</option></select></label><label className="form-label">Reply language<select value={replyLanguage} onChange={e => setReplyLanguage(e.target.value)}><option value="en">English</option><option value="hi">हिन्दी · Hindi</option></select></label><p className="help-note">For Flow dictation, also choose your language in the Flow app. For Romanized Hindi, select Hinglish there. Spoken Hindi replies need a Hindi voice installed on your device.</p><button className="primary-button full" onClick={() => setModal(null)}>Done</button></Modal>}
    {modal === 'examples' && <Modal title="Try saying it your way" onClose={() => setModal(null)} wide><p className="modal-intro">Read one aloud with the mic or Flow. “Use example text” sends text, not a voice recording.</p>{[[EXAMPLE, 'English'], [HINDI_EXAMPLE, 'Hindi'], ['Change parts to 1000; labour stays the same.', 'Correct a draft'], ['Which repairs are due tomorrow?', 'Find a job']].map(([phrase, label]) => <div className="example-item" key={label}><span>{label}</span><p>{phrase}</p><button className="text-button" onClick={() => { setModal(null); send(phrase, 'example'); }}>Use example text<Icon name="plus" size={15}/></button></div>)}</Modal>}
    {modal === 'edit' && draft && <EditModal draft={draft} onClose={() => setModal(null)} onChange={command => { setModal(null); send(command, 'button'); }}/>} 
    {modal === 'job' && selected && <Modal title={`Job ${selected.id}`} onClose={() => setModal(null)} wide><JobDetail job={selected}/><div className="detail-actions"><button className="outline-button" onClick={() => window.print()}><Icon name="print" size={17}/>Print card</button><button className="outline-button" onClick={() => { setModal(null); setNav('workshop'); send(`Find job ${selected.id}`, 'button'); }}>Ask about this job</button>{selected.status !== 'Collected' && <button className="primary-button" onClick={() => { setModal(null); setNav('workshop'); send(`Mark ${selected.id} ${selected.status === 'Ready' ? 'collected' : 'ready'}`, 'button'); }}>{selected.status === 'Ready' ? 'Record collection' : 'Mark ready'}</button>}</div></Modal>}
    {modal === 'about' && <Modal title="A job card you can talk to" onClose={() => setModal(null)} wide><div className="about-lead"><Mark/><p>BoloKaam keeps one repair workflow simple: speak, clarify, check, confirm and find it later.</p></div><h3>Your voice, your choice</h3><p>Use the browser microphone or dictate with Wispr Flow into the composer. Browser speech support and Hindi voices vary by device. Speech recognition may send audio to your browser’s speech provider; Flow uses its own service. Audio is not recorded or stored by this app.</p><h3>Check before it counts</h3><p>A local English/Hindi grammar extracts the supported repair details. It is not a general AI assistant. No model keys are required. Read-back, explicit confirmation and revision checks guard the save; they do not guarantee that speech will always be understood correctly.</p><h3>Where this workshop lives</h3><p>{store?.kind === 'browser' ? 'This hosted edition stores records in this browser using IndexedDB. They do not sync across devices. Export a copy before clearing browser data.' : store?.kind === 'mongodb' ? 'This Docker edition stores records in MongoDB. A browser session cookie keeps this workshop separate from other visitors.' : 'This local edition stores records in an atomic file on the server. Docker Compose uses MongoDB.'} Received transcripts and changes appear in Activity. This is a single-workshop prototype; use fictional details or aliases while evaluating it.</p><h3>When the network drops</h3><p>Keep the draft and retry. The same save request returns its original receipt, so an uncertain response does not create a second job. Fresh cloud-backed speech recognition still needs internet access.</p><button className="primary-button full" onClick={() => setModal(null)}>Back to the workshop</button></Modal>}
  </div>;
}

function Stat({ icon, label, value, note, color }) { return <article className="stat-card"><span className={`stat-icon ${color}`}><Icon name={icon} size={22}/></span><div><p>{label}</p><strong>{value}</strong><small>{note}</small></div></article>; }
function DraftCard({ draft, complete, busy, onConfirm, onCancel, onEdit, onRead }) {
  const fields = draft?.fields, t = totals(fields);
  return <section className={`draft-card ${complete ? 'complete' : ''}`} aria-label="Repair job card"><div className="draft-top"><span><Icon name="jobs" size={17}/>JOB CARD</span><span className="draft-state">{draft ? 'Draft · not saved' : 'Your next repair'}</span></div>{!draft ? <div className="empty-card"><div className="paper-illustration" aria-hidden="true"><div className="paper-hole"/><Mark small/><i/><i/><i/><span><Icon name="check" size={20}/></span></div><h3>A few words.<br/>Everything in place.</h3><p>Your repair card takes shape here as you speak. You check it before we save.</p><div className="card-promise"><Icon name="check" size={16}/>Nothing saved without your say.</div></div> : <>
    <div className="draft-customer"><span className="eyebrow">{draft.kind === 'update' ? `UPDATING ${draft.jobId}` : 'NEW REPAIR'}</span><h3>{fields.customer || 'Customer name'}</h3><span>{fields.appliance || 'Appliance not set'}</span>{draft.targetStatus && <Badge status={draft.targetStatus}/>}</div>
    <dl className="draft-fields"><div><dt>Problem</dt><dd>{fields.complaint || <em>Waiting for this detail</em>}</dd></div><div><dt>Pickup promise</dt><dd>{fields.pickupDate ? dateLabel(fields.pickupDate) : <em>Waiting for a date</em>}</dd></div></dl>
    <div className="estimate-lines"><div><span>Parts estimate</span><strong>{fields.partsPaise === null ? '—' : money(fields.partsPaise)}</strong></div><div><span>Labour estimate</span><strong>{fields.labourPaise === null ? '—' : money(fields.labourPaise)}</strong></div><div className="estimate-total"><span>Total estimate</span><strong>{fields.partsPaise === null || fields.labourPaise === null ? '—' : money(t.estimate)}</strong></div><div><span>Advance received</span><strong>{fields.advancePaise === null ? '—' : money(fields.advancePaise)}</strong></div></div>
    <div className="balance-summary"><span>Expected balance</span><strong>{fields.partsPaise === null || fields.labourPaise === null || fields.advancePaise === null ? '—' : money(t.balance)}</strong></div>
    <div className={`draft-tip ${complete ? 'ready' : ''}`}><Icon name={complete ? 'check' : 'info'} size={17}/>{complete ? 'Check the details, then say “confirm this card”.' : 'We’ll clarify the missing or uncertain details before saving.'}</div>
    <div className="draft-tools"><button className="text-button" onClick={onEdit} disabled={busy}><Icon name="edit" size={16}/>Change a detail</button><button className="text-button" onClick={onRead} disabled={busy}><Icon name="volume" size={16}/>Read back</button></div><button className="primary-button full confirm-button" onClick={onConfirm} disabled={!complete || busy}><Icon name="check" size={18}/>{draft.kind === 'update' ? 'Confirm update' : 'Confirm & save job'}</button><button className="cancel-button" onClick={onCancel} disabled={busy}>Cancel draft</button>
  </>}</section>;
}
function EditModal({ draft, onClose, onChange }) {
  const [field, setField] = useState('partsPaise');
  const [value, setValue] = useState(draft.fields.partsPaise === null ? '' : String(draft.fields.partsPaise / 100));
  const labels = { customer: 'customer', appliance: 'appliance', complaint: 'problem', partsPaise: 'parts', labourPaise: 'labour', advancePaise: 'advance received', pickupDate: 'pickup' };
  function switchField(key) { setField(key); const v = draft.fields[key]; setValue(v === null ? '' : key.endsWith('Paise') ? String(v / 100) : String(v)); }
  return <Modal title="Change one detail" onClose={onClose}><p className="modal-intro">The updated card will be read back and need your confirmation again.</p><form onSubmit={e => { e.preventDefault(); onChange(`Change ${labels[field]} to ${value}${field.endsWith('Paise') ? ' rupees' : ''}`); }}><label className="form-label">Detail<select value={field} onChange={e => switchField(e.target.value)}>{Object.entries({ ...FIELD_NAMES, appliance: 'Appliance' }).map(([key, name]) => <option value={key} key={key}>{name}</option>)}</select></label><label className="form-label">Correct value<input autoFocus required maxLength={160} type={field === 'pickupDate' ? 'date' : field.endsWith('Paise') ? 'number' : 'text'} min={field.endsWith('Paise') ? '0' : undefined} step={field.endsWith('Paise') ? '.01' : undefined} value={value} onChange={e => setValue(e.target.value)}/></label><button className="primary-button full" type="submit">Update draft</button></form></Modal>;
}
function JobDetail({ job }) {
  const t = totals(job);
  return <div className="print-card"><div className="detail-title"><div><h3>{job.customer}</h3><p>{job.appliance} · {job.complaint}</p></div><Badge status={job.status}/></div>{job.isSample && <p className="sample-note">Fictional sample job</p>}<dl className="detail-grid"><div><dt>Pickup promise</dt><dd>{dateLabel(job.pickupDate)}</dd></div><div><dt>Revision</dt><dd>{job.version}</dd></div><div><dt>Parts estimate</dt><dd>{money(job.partsPaise)}</dd></div><div><dt>Labour estimate</dt><dd>{money(job.labourPaise)}</dd></div><div><dt>Total estimate</dt><dd>{money(t.estimate)}</dd></div><div><dt>Advance recorded</dt><dd>{money(job.advancePaise)}</dd></div></dl><div className="balance-summary"><span>Expected balance</span><strong>{money(t.balance)}</strong></div><p className="help-note">This is a repair job card, not a tax invoice. An advance is a user-entered record, not bank verification.</p><details className="history"><summary>View change history</summary>{job.history.map((item, i) => <div key={i}><strong>{item.action}</strong><span>{new Date(item.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>{item.transcripts?.map((line, n) => <p key={n}>{line}</p>)}</div>)}</details></div>;
}

createRoot(document.getElementById('root')).render(<App/>);
