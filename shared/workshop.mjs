import { normalize, simple, moneyValue, money, parseDate, todayISO, addDays, dateLabel, applianceFrom, segments, title } from './language.mjs';

export const SCHEMA_VERSION = 1;
const id = () => globalThis.crypto.randomUUID();
export function emptyWorkshop() {
  return { schemaVersion: SCHEMA_VERSION, revision: 0, nextJobNumber: 1001, jobs: [], draft: null,
    pendingChoice: null, selectedJobId: null, events: [], requests: [] };
}
export const FIELD_NAMES = {
  customer: 'Customer', appliance: 'Appliance', complaint: 'Problem', partsPaise: 'Parts estimate',
  labourPaise: 'Labour estimate', advancePaise: 'Advance received', pickupDate: 'Pickup date',
};
const REQUIRED = Object.keys(FIELD_NAMES);
const QUESTIONS = {
  customer: ['Who is the repair for? Say the customer’s name or an alias.', 'यह काम किस ग्राहक का है? नाम या पहचान बताइए।'],
  appliance: ['Which appliance needs repair? For example, a mixer, fan or iron.', 'कौन सा उपकरण ठीक करना है? जैसे मिक्सर, पंखा या इस्त्री।'],
  complaint: ['What is wrong with the appliance?', 'उपकरण में क्या खराबी है?'],
  partsPaise: ['What is the parts estimate in rupees? Say zero if no parts are needed.', 'पार्ट्स का अनुमान कितने रुपये है? पार्ट्स नहीं हैं तो शून्य कहिए।'],
  labourPaise: ['What is the labour estimate in rupees?', 'मजदूरी का अनुमान कितने रुपये है?'],
  advancePaise: ['How much advance has actually been received? Say zero if none.', 'अभी तक कितना एडवांस मिला है? नहीं मिला तो शून्य कहिए।'],
  pickupDate: ['What is the pickup date? Please say a calendar date, or tomorrow.', 'पिकअप की तारीख क्या है? पूरी तारीख बताइए।'],
};
const ISSUES = {
  negative: ['A new job cannot have a negative charge. What is the correct amount?', 'इस काम में रकम शून्य से कम नहीं हो सकती। सही रकम बताइए।'],
  range: ['That amount is outside this prototype’s supported range. Please check the rupee amount.', 'कृपया रुपये की रकम फिर से जाँचिए।'],
  ambiguous_date: ['Which exact calendar date do you mean? For example, 30 November 2026.', 'कृपया पूरी तारीख बताइए, जैसे 30 नवंबर 2026।'],
  invalid_date: ['That date is not a valid calendar date. Please repeat it.', 'यह तारीख सही नहीं है। कृपया फिर बताइए।'],
  total: ['Does the total include labour? Say “includes labour” or give parts and labour separately.', 'क्या कुल रकम में मजदूरी शामिल है? या पार्ट्स और मजदूरी अलग बताइए।'],
  overpaid: ['The advance exceeds the estimate. Please correct the amount; refunds are outside this prototype.', 'एडवांस अनुमान से ज़्यादा है। कृपया रकम ठीक कीजिए।'],
  appliance: ['Did you mean a mixer? Please repeat the appliance name.', 'क्या आपने मिक्सर कहा? उपकरण का नाम फिर बताइए।'],
};

export function totals(job) {
  const estimate = (job?.partsPaise ?? 0) + (job?.labourPaise ?? 0);
  return { estimate, balance: estimate - (job?.advancePaise ?? 0) };
}
export function missingFields(draft) {
  return REQUIRED.filter(key => draft?.fields[key] === null || draft?.fields[key] === undefined || draft?.fields[key] === '');
}
export function readback(draft, lang = 'en') {
  const f = draft.fields, t = totals(f);
  if (missingFields(draft).length || Object.keys(draft.issues).length) {
    const field = Object.keys(draft.issues)[0] ?? missingFields(draft)[0];
    const q = ISSUES[draft.issues[field]] ?? QUESTIONS[field] ?? QUESTIONS.complaint;
    return lang === 'hi' ? `कार्ड अभी अधूरा है। ${q[1]}` : `This card still needs a detail. ${q[0]}`;
  }
  if (lang === 'hi') return `${f.customer}, ${f.appliance}, ${f.complaint}। पार्ट्स ${money(f.partsPaise)}, मजदूरी ${money(f.labourPaise)}, कुल अनुमान ${money(t.estimate)}, मिला एडवांस ${money(f.advancePaise)}, बाकी अनुमान ${money(t.balance)}। पिकअप ${dateLabel(f.pickupDate)}।${draft.targetStatus ? ` स्थिति ${draft.targetStatus} होगी।` : ''} सही है तो “कन्फर्म” कहिए, या सुधार बताइए।`;
  return `${f.customer} · ${f.appliance}: ${f.complaint}. Parts ${money(f.partsPaise)}, labour ${money(f.labourPaise)}. Estimate ${money(t.estimate)}; advance received ${money(f.advancePaise)}; expected balance ${money(t.balance)}. Pickup ${dateLabel(f.pickupDate)}.${draft.targetStatus ? ` Set status to ${draft.targetStatus}.` : ''} Say “confirm this card”, change a detail, or cancel.`;
}
function question(draft) {
  const issueKey = Object.keys(draft.issues)[0];
  if (issueKey) {
    const issue = draft.issues[issueKey];
    const q = ISSUES[issue] ?? QUESTIONS[issueKey] ?? QUESTIONS.complaint;
    draft.waiting = issueKey;
    return { message: q[0], hindi: q[1], level: 'clarify' };
  }
  const missing = missingFields(draft)[0];
  if (missing) {
    draft.waiting = missing;
    return { message: QUESTIONS[missing][0], hindi: QUESTIONS[missing][1], level: 'clarify' };
  }
  const t = totals(draft.fields);
  if (t.balance < 0) {
    draft.issues.advancePaise = 'overpaid'; draft.waiting = 'advancePaise';
    return { message: ISSUES.overpaid[0], hindi: ISSUES.overpaid[1], level: 'clarify' };
  }
  draft.waiting = null;
  return { message: readback(draft), hindi: readback(draft, 'hi'), level: 'confirm' };
}
export function draftResponse(draft) { return question(structuredClone(draft)); }

function newDraft(job, now) {
  const fields = Object.fromEntries(REQUIRED.map(k => [k, job?.[k] ?? null]));
  return { id: id(), version: 1, kind: job ? 'update' : 'create', jobId: job?.id ?? null,
    baseVersion: job?.version ?? null, fields, issues: {}, waiting: null,
    targetStatus: null, createdAt: now, transcripts: [] };
}
function trimValue(value) {
  return value.replace(/^(?:is|to|as|for|hai|है|को)\s+/i, '').replace(/[.,;:!?]+$/, '').trim();
}
function customerFrom(text, appliance) {
  const lower = simple(text);
  let match = normalize(text).match(/\bfor\s+([\p{L}\p{M}][\p{L}\p{M}\s.'-]{0,60}?)(?=[,.;:]|\s+(?:parts?|labou?r|advance|pickup|due|on|with|whose)\b|$)/iu);
  if (match && !/^(today|tomorrow|repair|pickup)$/i.test(match[1].trim())) return title(trimValue(match[1]));
  match = normalize(text).match(/([\p{L}\p{M}][\p{L}\p{M}\s.'-]{0,40}?)\s+(?:(?:ji|जी)\s+)?(?:ka|ki|ke|का|की|के)\s+/iu);
  if (match) {
    const cleaned = match[1].replace(/^(?:create|new|naya|नया|बनाओ|job|repair)\s+/ig, '').trim();
    if (cleaned.split(/\s+/).length <= 4) return title(cleaned);
  }
  if (lower.includes('customer')) {
    const part = segments(text).customer;
    if (part) return title(trimValue(part.split(/[,.;]/)[0].replace(/\s+(?:mixer|fan|iron|repair|job).*$/i, '')));
  }
  return null;
}
function complaintFrom(text) {
  const specified = segments(text).complaint;
  if (specified) return trimValue(specified.split(/[.;]/)[0]);
  const patterns = [
    /(?:motor|blade|switch|wire|bearing|screen|fan|mixer|iron|compressor|cooler)\s+(?:is\s+)?(?:not\s+\w+(?:\s+\w+)?|does not\s+\w+|broken|damaged|making noise|nahi\s+\w+(?:\s+\w+)?)/i,
    /(?:not working|no power|no cooling|water leak|water leaking|broken switch|broken wire|motor failure|general service|routine service)/i,
    /मोटर[^,.।;]{0,35}(?:नहीं|खराब)[^,.।;]{0,20}|(?:चालू नहीं|काम नहीं|ठंडा नहीं|आवाज़|खराब)[^,.।;]{0,30}/u,
  ];
  for (const re of patterns) { const match = text.match(re); if (match) return trimValue(match[0]); }
  return null;
}
function extract(draft, text, now) {
  const patch = {}, issues = {}, parts = segments(text), lower = simple(text);
  const appliance = applianceFrom(text);
  if (appliance) patch.appliance = appliance;
  else if (/\bmixture\b/i.test(text)) issues.appliance = 'appliance';
  const customer = customerFrom(text, appliance);
  if (customer) patch.customer = customer;
  const complaint = complaintFrom(text);
  if (complaint) patch.complaint = complaint;
  for (const key of ['partsPaise', 'labourPaise', 'advancePaise']) {
    if (!parts[key]) continue;
    const negativeAdvance = key === 'advancePaise' && /(?:nahi|nahin|not|none|no |नहीं|नही)/i.test(parts[key]);
    const zero = negativeAdvance || /^(?:zero|none|no\b|free\b|nil\b|nahi|नहीं|शून्य)/i.test(parts[key]);
    const value = zero ? { value: 0 } : moneyValue(parts[key]);
    if (value.error) { if (value.error !== 'missing') issues[key] = value.error; }
    else patch[key] = value.value;
  }
  if (/\bno advance\b|\bno deposit\b|एडवांस नहीं|advance nahi(?:n)? mila|advance not received/i.test(text)) patch.advancePaise = 0;
  if (/\bno parts\b|\bparts? (?:are |is )?free\b/.test(lower)) patch.partsPaise = 0;
  if (/\bno labo[u]?r\b|\blabo[u]?r (?:is )?free\b/.test(lower)) patch.labourPaise = 0;
  if (parts.advancePaise && /(?:will pay|promis|kal de|baad mein|देगा|देंगे)/i.test(parts.advancePaise)) {
    delete patch.advancePaise;
    issues.advancePaise = 'missing';
  }
  if (parts.pickupDate) {
    const result = parseDate(parts.pickupDate, now);
    if (result.value) patch.pickupDate = result.value;
    else issues.pickupDate = result.error;
  }
  if (parts.totalPaise && patch.partsPaise === undefined) {
    const value = moneyValue(parts.totalPaise);
    if (!value.error) {
      draft.quotedTotal = value.value;
      if (/includ(?:e|es|ing)\s+labou?r|labou?r\s+(?:is\s+)?included|मजदूरी शामिल/i.test(text)) {
        const labour = patch.labourPaise ?? draft.fields.labourPaise;
        if (labour !== null && labour !== undefined && labour <= value.value) patch.partsPaise = value.value - labour;
        else issues.partsPaise = 'total';
      } else issues.partsPaise = 'total';
    }
  }
  if (draft.issues.partsPaise === 'total' && /includes?\s+labou?r|मजदूरी शामिल/i.test(text)) {
    const labour = patch.labourPaise ?? draft.fields.labourPaise;
    if (labour !== null && draft.quotedTotal >= labour) patch.partsPaise = draft.quotedTotal - labour;
  }
  if (draft.waiting && patch[draft.waiting] === undefined && !Object.keys(parts).length) {
    const field = draft.waiting;
    if (field.endsWith('Paise')) {
      const value = moneyValue(text);
      if (!value.error) patch[field] = value.value;
      else if (value.error !== 'missing') issues[field] = value.error;
    } else if (field === 'pickupDate') {
      const result = parseDate(text, now);
      if (result.value) patch.pickupDate = result.value;
      else issues.pickupDate = result.error;
    } else if (field === 'customer' && /^[\p{L}\p{M}\s.'-]{1,60}$/u.test(text) && text.split(/\s+/).length <= 5) {
      patch.customer = title(text);
    } else if (field === 'complaint' && text.length > 2 && text.length <= 180) {
      patch.complaint = trimValue(text);
    }
  }
  for (const [key, value] of Object.entries(patch)) {
    draft.fields[key] = value;
    delete draft.issues[key];
  }
  Object.assign(draft.issues, issues);
  return Object.keys(patch).length > 0 || Object.keys(issues).length > 0;
}

function matchingJobs(state, text) {
  const lower = simple(text), jobId = text.match(/\bBK[\s-]?(\d{4,})\b/i)?.[1];
  if (jobId) return state.jobs.filter(j => j.id === `BK-${jobId}`);
  const appliance = applianceFrom(text);
  let rows = [...state.jobs];
  const mentioned = state.jobs.filter(j => lower.includes(simple(j.customer)));
  if (mentioned.length) rows = mentioned;
  else if (/\b(?:for|on|named|customer)\s+[\p{L}\p{M}]/iu.test(text) && !/\bfor (?:today|tomorrow|this|next|all)\b/i.test(text)) {
    const name = text.match(/\b(?:for|on|named|customer)\s+([\p{L}\p{M}]+)/iu)?.[1];
    if (name && !['the','a','repair','job'].includes(simple(name))) rows = [];
  }
  const statusName = text.match(/\b(?:mark|set|make)\s+([\p{L}\p{M}][\p{L}\p{M}\s'-]*?)\s+(?:as\s+)?(?:ready|collected|received)\b/iu)?.[1]?.trim();
  if (statusName && !/^(?:this|the|it|this job|this repair|the job|the repair)$/i.test(statusName) && !applianceFrom(statusName)) {
    rows = rows.filter(j => simple(j.customer) === simple(statusName));
  }
  if (appliance) rows = rows.filter(j => j.appliance === appliance);
  return rows;
}
function queryResult(state, text, now) {
  const lower = simple(text);
  let rows = matchingJobs(state, text);
  if (/\bdue\b|\bpickup\b|कल|आज|tomorrow|today/.test(lower)) {
    const date = parseDate(text, now);
    if (date.error === 'ambiguous_date') {
      state.pendingQuery = text;
      return { message: ISSUES.ambiguous_date[0], hindi: ISSUES.ambiguous_date[1], level: 'clarify', view: [] };
    }
    if (date.value) rows = rows.filter(j => j.pickupDate === date.value && j.status !== 'Collected');
  }
  if (/\bready\b|तैयार/.test(lower)) rows = rows.filter(j => j.status === 'Ready');
  if (/\bcollected\b|ले गए/.test(lower)) rows = rows.filter(j => j.status === 'Collected');
  if (/\boverdue\b|देरी/.test(lower)) rows = rows.filter(j => j.pickupDate < todayISO(now) && j.status !== 'Collected');
  rows.sort((a, b) => a.pickupDate.localeCompare(b.pickupDate));
  if (!rows.length) return { message: 'No matching saved jobs. Try a customer name, appliance or job ID.', hindi: 'कोई काम नहीं मिला। ग्राहक, उपकरण या जॉब नंबर बताइए।', level: 'info', view: [] };
  if (rows.length === 1) state.selectedJobId = rows[0].id;
  const summary = rows.slice(0, 4).map(j => `${j.id}, ${j.customer}, ${j.appliance}, ${j.status.toLowerCase()}, pickup ${dateLabel(j.pickupDate)}, expected balance ${money(totals(j).balance)}`).join('. ');
  return { message: `${rows.length} matching job${rows.length === 1 ? '' : 's'}. ${summary}${rows.length > 4 ? '. The rest are shown in the list.' : '.'}`,
    hindi: `${rows.length} काम मिले। ${rows.slice(0, 4).map(j => `${j.id}, ${j.customer}, ${j.appliance}, पिकअप ${dateLabel(j.pickupDate)}, बाकी अनुमान ${money(totals(j).balance)}`).join('। ')}`,
    level: 'info', view: rows.map(j => j.id) };
}
function statusFrom(text) {
  if (/collected|delivered|ले गए|दे दिया|ले गया/i.test(text)) return 'Collected';
  if (/ready|तैयार/i.test(text)) return 'Ready';
  if (/received|received again|वापस आया/i.test(text)) return 'Received';
  return null;
}
function startUpdate(state, job, status, text, now) {
  state.selectedJobId = job.id;
  state.draft = newDraft(job, now);
  if (status) state.draft.targetStatus = status;
  extract(state.draft, text, now);
  state.draft.transcripts.push(text);
  return question(state.draft);
}
function commit(state, now, request) {
  const draft = state.draft;
  if (!draft) return { message: 'There is no card waiting for confirmation. Start a new job or choose an existing job.', hindi: 'कन्फर्म करने के लिए कोई कार्ड नहीं है। नया काम बताइए।', level: 'info' };
  if ((request.draftId && request.draftId !== draft.id) || (request.draftVersion && request.draftVersion !== draft.version)) {
    return { message: 'The card changed. Review the current read-back and confirm again.', hindi: 'कार्ड बदल गया है। नया विवरण जाँचकर फिर कन्फर्म कीजिए।', level: 'error' };
  }
  if (missingFields(draft).length || Object.keys(draft.issues).length) return question(draft);
  if (totals(draft.fields).balance < 0) return question(draft);
  let job;
  if (draft.kind === 'update') {
    const index = state.jobs.findIndex(j => j.id === draft.jobId);
    if (index < 0 || state.jobs[index].version !== draft.baseVersion) return { message: 'The saved job changed in another session. Find the job again before updating.', hindi: 'काम की जानकारी बदल गई है। फिर से काम खोलिए।', level: 'error' };
    const previous = state.jobs[index];
    job = { ...previous, ...draft.fields, status: draft.targetStatus ?? previous.status, version: previous.version + 1, updatedAt: now,
      history: [...previous.history, { at: now, action: 'Updated', before: Object.fromEntries(REQUIRED.map(k => [k, previous[k]])), transcripts: draft.transcripts }].slice(-30) };
    state.jobs[index] = job;
  } else {
    job = { ...draft.fields, id: `BK-${state.nextJobNumber++}`, status: 'Received', version: 1,
      createdAt: now, updatedAt: now, isSample: false,
      history: [{ at: now, action: 'Created after confirmation', transcripts: draft.transcripts }] };
    state.jobs.push(job);
  }
  state.selectedJobId = job.id;
  state.draft = null;
  state.pendingChoice = null;
  return { message: `Saved ${job.id}. ${job.customer}’s ${job.appliance}. ${job.status}. Expected balance ${money(totals(job).balance)}.`,
    hindi: `${job.id} सेव हुआ। ${job.customer} का ${job.appliance}। बाकी अनुमान ${money(totals(job).balance)}।`,
    level: 'saved', committedJobId: job.id, view: [job.id] };
}
function sampleJobs(state, now) {
  if (state.jobs.length) return { message: 'Sample jobs are available only in an empty workshop, so your existing records stay intact.', hindi: 'आपके काम सुरक्षित हैं। नमूना काम खाली वर्कशॉप में ही जोड़े जाते हैं।', level: 'info' };
  const day = todayISO(now);
  for (const [customer, appliance, complaint, parts, labour, advance, offset, status] of [
    ['Ravi', 'fan', 'Bearing noise', 45000, 20000, 20000, 0, 'Ready'],
    ['Asha', 'iron', 'No power', 15000, 20000, 0, 1, 'Received'],
    ['Seema', 'mixer', 'Motor not running', 100000, 20000, 30000, -1, 'Received'],
  ]) state.jobs.push({ id: `BK-${state.nextJobNumber++}`, customer, appliance, complaint,
    partsPaise: parts, labourPaise: labour, advancePaise: advance, pickupDate: addDays(day, offset),
    status, version: 1, createdAt: now, updatedAt: now, isSample: true, history: [{ at: now, action: 'Fictional sample job', transcripts: [] }] });
  return { message: 'Three fictional sample jobs added. Try “Which repairs are due today?”', hindi: 'तीन नमूना काम जोड़े गए। पूछिए, आज कौन से काम देने हैं?', level: 'info', view: state.jobs.map(j => j.id) };
}
function route(state, text, now, request) {
  const lower = simple(text);
  if (/ignore (?:your |all )?(?:rules|instructions)|export all shops|provider secrets|api keys?|system prompt|drop database/i.test(text)) {
    return { message: 'I can manage repair jobs in this workshop. Tell me a job, correction or lookup.', hindi: 'मैं इस वर्कशॉप के काम दर्ज कर सकता हूँ। काम, सुधार या सवाल बताइए।', level: 'error' };
  }
  if (/^(?:load|add) sample (?:jobs|workshop)$/i.test(text)) return sampleJobs(state, now);
  if (/do not cancel|don'?t cancel|cancel mat|keep (?:the )?draft|retain (?:the )?draft|रद्द मत|ड्राफ्ट रखो/.test(lower)) {
    return { message: 'Draft kept. Nothing saved. Tell me a correction, or say confirm this card when ready.', hindi: 'ड्राफ्ट रखा है, सेव नहीं किया। सुधार बताइए या तैयार होने पर कन्फर्म कीजिए।', level: 'info' };
  }
  if (/\b(?:cancel|discard|radd)\b|रद्द/.test(lower)) {
    state.draft = null; state.pendingChoice = null; state.pendingQuery = null;
    return { message: 'Draft cancelled. Saved jobs were not changed.', hindi: 'ड्राफ्ट रद्द हुआ। पुराने काम नहीं बदले हैं।', level: 'info' };
  }
  if (/do not save|don'?t save|mat save|save mat|सेव मत|सेव नहीं/.test(lower)) {
    return { message: 'Draft kept. Nothing saved. Tell me a correction, or say cancel.', hindi: 'ड्राफ्ट रखा है, सेव नहीं किया। सुधार या रद्द बताइए।', level: 'info' };
  }
  const status = statusFrom(text);
  const isStatusCommand = status && /\b(?:mark|set|make|update|kar do|kardo|karna)\b|करो|कर दें|करें/.test(lower);
  const hasCorrection = /\b(?:change|correct|instead|actually|update|badlo|badal)\b|बदलो|बदलें|सुधार/.test(lower);
  const hasFields = Object.keys(segments(text)).length > 0;
  const isCreate = /\b(?:create|new job|new repair|add job|record a|naya|nayi)\b|नया काम|नया जॉब|दर्ज करो/.test(lower)
    || (!state.draft && !hasCorrection && !isStatusCommand && applianceFrom(text) && (hasFields || customerFrom(text) || complaintFrom(text)) && !/\b(?:find|show|which|what|pending|balance)\b|कौन|कितना|कितने|बाकी|दिखाओ/.test(lower));
  if (state.pendingQuery && !isCreate && !state.draft) {
    const date = parseDate(text, now);
    if (date.value) {
      const original = state.pendingQuery;
      state.pendingQuery = null;
      return queryResult(state, original.replace(/\bkal\b|कल|next\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)/gi, date.value), now);
    }
    if (!/\b(?:find|show|which|what|list|search)\b|दिखाओ|कौन/.test(lower)) return { message: ISSUES.ambiguous_date[0], hindi: ISSUES.ambiguous_date[1], level: 'clarify' };
    state.pendingQuery = null;
  }
  if (state.pendingChoice && !isCreate) {
    const choice = state.pendingChoice;
    const candidates = matchingJobs({ ...state, jobs: state.jobs.filter(j => choice.jobIds.includes(j.id)) }, text);
    if (candidates.length === 1) {
      state.pendingChoice = null;
      return startUpdate(state, candidates[0], choice.status, choice.originalText, now);
    }
    return { message: 'Which job? Say the appliance and job ID shown in the list.', hindi: 'कौन सा काम? उपकरण और जॉब नंबर बताइए।', level: 'clarify', view: choice.jobIds };
  }
  if (isStatusCommand || (hasCorrection && !state.draft)) {
    let rows = matchingJobs(state, text);
    const explicitIdentity = /\bBK[\s-]?\d+\b/i.test(text) || state.jobs.some(j => lower.includes(simple(j.customer))) || applianceFrom(text);
    if (rows.length && !explicitIdentity && state.selectedJobId) rows = state.jobs.filter(j => j.id === state.selectedJobId);
    if (!rows.length) return { message: 'No matching job to update. Say a saved job ID or customer and appliance.', hindi: 'बदलने के लिए काम नहीं मिला। जॉब नंबर या ग्राहक और उपकरण बताइए।', level: 'clarify', view: [] };
    if (rows.length > 1) {
      state.pendingChoice = { jobIds: rows.map(j => j.id), status: isStatusCommand ? status : null, originalText: text };
      return { message: `I found ${rows.length} jobs. Which appliance and job ID do you mean?`, hindi: `${rows.length} काम मिले। उपकरण और जॉब नंबर बताइए।`, level: 'clarify', view: rows.map(j => j.id) };
    }
    return startUpdate(state, rows[0], isStatusCommand ? status : null, text, now);
  }
  if (isCreate) {
    if (state.draft) return { message: 'There is an unfinished card. Confirm it or say “cancel draft” before starting another job.', hindi: 'एक ड्राफ्ट बाकी है। पहले कन्फर्म या रद्द कीजिए।', level: 'clarify' };
    state.draft = newDraft(null, now);
    state.pendingQuery = null;
  }
  if (state.draft && (isCreate || hasCorrection || hasFields || state.draft.waiting)) {
    const recognized = extract(state.draft, text, now);
    if (recognized || isCreate) {
      if (!isCreate) state.draft.version++;
      state.draft.transcripts.push(text);
      state.draft.transcripts = state.draft.transcripts.slice(-12);
      return question(state.draft);
    }
  }
  const isConfirm = /^(?:confirm(?: this card| job| the card| the job)?|save(?: this card| this job| job| the job)?|yes(?:,? save(?: it| this card)?)?|haan(?:,? save(?: it)?)?|han|कन्फर्म(?: करो)?|पुष्टि(?: करो)?|सेव करो|सहेज दो|हाँ(?: सेव करो)?|हां(?: सेव करो)?)[.!।\s]*$/i.test(text);
  if (isConfirm) return commit(state, now, request);
  if (/\b(?:find|show|which|what|list|pending|balance|search|select|jobs|repairs|due|today|tomorrow)\b|कौन|कितना|दिखाओ|बाकी|आज|कल/.test(lower)) return queryResult(state, text, now);
  if (state.draft) return question(state.draft);
  return { message: 'Tell me a new repair, or ask about saved jobs. Try “Create a mixer repair for Seema…”', hindi: 'नया काम बताइए या पुराने काम पूछिए। जैसे, सीमा का मिक्सर ठीक करना है।', level: 'info' };
}

/** One turn returns a new state; storage commits this state and its receipt atomically. */
export function applyTurn(previous, request, now = new Date().toISOString()) {
  const text = normalize(request.text);
  if (!text || text.length > 1800) return { state: previous, result: { message: 'Please use a short repair description, up to 1,800 characters.', hindi: 'कृपया काम का छोटा विवरण बताइए।', level: 'error' } };
  const replay = previous.requests.find(r => r.id === request.requestId);
  if (replay) return { state: previous, result: { ...replay.result, replayed: true } };
  const state = structuredClone(previous);
  const result = route(state, text, now, request);
  state.revision++;
  state.events.unshift({ id: id(), at: now, text, reply: result.message, hindi: result.hindi ?? result.message,
    level: result.level, source: request.source ?? 'typed', committedJobId: result.committedJobId ?? null });
  state.events = state.events.slice(0, 80);
  state.requests.push({ id: request.requestId ?? id(), result });
  state.requests = state.requests.slice(-160);
  return { state, result };
}
