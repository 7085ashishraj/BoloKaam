import React, {useEffect,useRef,useId} from 'react';

export function Icon({ name, size = 20, ...props }) {
  const paths = {
    copy:<><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></>,
    settings:<><circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>,
    board:<><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18M5 7h2m4 4h2m4-4h2"/></>,
    restore:<><path d="M3 9a9 9 0 1 1 0 6M3 3v6h6M12 7v5l3 2"/></>,
    shield:<><path d="m12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6l9-4Z"/><path d="m8 12 3 3 5-6"/></>,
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
export function Mark({ small = false }) {
  return <span className={`brand-mark ${small ? 'small' : ''}`} aria-hidden="true"><i/><i/><i/><i/></span>;
}
export function Badge({ status }) { return <span className={`job-badge ${status.toLowerCase()}`}><span/>{status}</span>; }
export function Modal({ title, children, onClose, wide = false }) {
  const ref = useRef(null),headingId=useId();
  useEffect(() => {
    const before = document.activeElement;
    if(ref.current && !ref.current.open)ref.current.showModal();
    return () => { before?.focus?.(); };
  }, []);
  return <dialog ref={ref} aria-labelledby={headingId} className={`modal ${wide ? 'wide' : ''}`} onCancel={onClose} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="modal-heading"><h2 id={headingId}>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><Icon name="close"/></button></div>{children}
  </dialog>;
}
export function Stat({ icon, label, value, note, color }) { return <article className="stat-card"><span className={`stat-icon ${color}`}><Icon name={icon} size={22}/></span><div><p>{label}</p><strong>{value}</strong><small>{note}</small></div></article>; }
