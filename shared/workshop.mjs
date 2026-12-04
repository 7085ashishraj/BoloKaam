import { normalize, simple, moneyValue, money, parseDate, todayISO, addDays, dateLabel, applianceFrom, segments, title } from './language.mjs';
import { customerName, problemDescription, safeNameAnswer } from './intake.mjs';
import { ledgerTotals, paymentMethod, isPaymentRequest, paymentWasNotReceived, wantsCollection,
  acceptsOutstanding, workshopSummary, isDailyReport, requestSignature } from './ledger.mjs';
import { DEFAULT_PROFILE } from './profile.mjs';

export const SCHEMA_VERSION = 2;
const id = () => globalThis.crypto.randomUUID();
export function emptyWorkshop() {
  return { schemaVersion: SCHEMA_VERSION, revision: 0, profile:{...DEFAULT_PROFILE}, nextJobNumber: 1001, jobs: [], draft: null,
    pendingChoice: null, pendingQuery: null, selectedJobId: null, events: [], requests: [] };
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
  ambiguous_date: ['Which exact calendar date do you mean? Please say the day, month and year.', 'कृपया दिन, महीना और साल सहित पूरी तारीख बताइए।'],
  invalid_date: ['That date is not a valid calendar date. Please repeat it.', 'यह तारीख सही नहीं है। कृपया फिर बताइए।'],
  total: ['Does the total include labour? Say “includes labour” or give parts and labour separately.', 'क्या कुल रकम में मजदूरी शामिल है? या पार्ट्स और मजदूरी अलग बताइए।'],
  overpaid: ['The advance exceeds the estimate. Please correct the amount; refunds are outside this prototype.', 'एडवांस अनुमान से ज़्यादा है। कृपया रकम ठीक कीजिए।'],
  appliance: ['Did you mean a mixer? Please repeat the appliance name.', 'क्या आपने मिक्सर कहा? उपकरण का नाम फिर बताइए।'],
  ambiguous_amount: ['Please give one exact rupee amount, rather than a range or alternatives.', 'कृपया रुपये की एक निश्चित रकम बताइए।'],
};

export function totals(job) {
  const {estimate,balance}=ledgerTotals(job);
  return {estimate,balance};
}
export function draftTotals(draft) { return ledgerTotals({...draft?.fields,payments:draft?.existingPayments??[]}); }
export function missingFields(draft) {
  const fields=REQUIRED.filter(key => draft?.fields[key] === null || draft?.fields[key] === undefined || draft?.fields[key] === '');
  if(draft?.kind==='payment' && draft.payment?.amountPaise==null) fields.push('paymentAmountPaise');
  return fields;
}
export function readback(draft, lang = 'en') {
  if(draft.kind==='payment') return paymentReadback(draft,lang);
  const f = draft.fields, t = draftTotals(draft);
  if (missingFields(draft).length || Object.keys(draft.issues).length) {
    const field = Object.keys(draft.issues)[0] ?? missingFields(draft)[0];
    const q = ISSUES[draft.issues[field]] ?? QUESTIONS[field] ?? QUESTIONS.complaint;
    return lang === 'hi' ? `कार्ड अभी अधूरा है। ${q[1]}` : `This card still needs a detail. ${q[0]}`;
  }
  if (lang === 'hi') return `${f.customer}, ${f.appliance}, ${f.complaint}। पार्ट्स ${money(f.partsPaise)}, मजदूरी ${money(f.labourPaise)}, कुल अनुमान ${money(t.estimate)}, दर्ज भुगतान ${money(t.paid)}, बाकी अनुमान ${money(t.balance)}। पिकअप ${dateLabel(f.pickupDate)}।${draft.targetStatus ? ` स्थिति ${draft.targetStatus} होगी।` : ''} सही है तो “कन्फर्म” कहिए, या सुधार बताइए।`;
  return `${f.customer} · ${f.appliance}: ${f.complaint}. Parts ${money(f.partsPaise)}, labour ${money(f.labourPaise)}. Estimate ${money(t.estimate)}; recorded paid ${money(t.paid)}; expected balance ${money(t.balance)}. Pickup ${dateLabel(f.pickupDate)}.${draft.targetStatus ? ` Set status to ${draft.targetStatus}.` : ''} Say “confirm this card”, change a detail, or cancel.`;
}
function question(draft) {
  if(draft.kind==='payment') return paymentQuestion(draft);
  const balance=draftTotals(draft).balance;
  if(balance>=0 && draft.issues.advancePaise==='overpaid') delete draft.issues.advancePaise;
  if(draft.targetStatus==='Collected' && balance>0 && !draft.creditAccepted) {
    draft.issues.collection='unpaid'; draft.waiting='collection';
    return {message:`${money(balance)} is still due. Record the remaining payment, or explicitly say “collect with unpaid balance” to keep it on credit. Nothing has changed.`,
      hindi:`${money(balance)} बाकी हैं। बाकी भुगतान दर्ज कीजिए, या उधार पर देने के लिए “उधार पर दे दो” कहिए। अभी कुछ नहीं बदला।`,level:'clarify'};
  }
  delete draft.issues.collection;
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
  const t = draftTotals(draft);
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
    targetStatus: null, existingPayments:job?.payments??[], creditAccepted:false,
    createdAt: now, transcripts: [] };
}
function trimValue(value) {
  return value.replace(/^(?:is|to|as|for|hai|है|को)\s+/i, '').replace(/[.,;:!?]+$/, '').trim();
}
function customerFrom(text, appliance) {
  return customerName(text);
}
function complaintFrom(text) {
  return problemDescription(text);
}
function extract(draft, text, now) {
  const fieldText=text.replace(/\b(?:BK|B\s+K|bee\s+kay|job(?: number| id)?)[\s-]*\d{4,}\b/giu,' ');
  const patch = {}, issues = {}, parts = segments(fieldText), lower = simple(text);
  const appliance = applianceFrom(text);
  if (appliance) patch.appliance = appliance;
  else if (/\bmixture\b/i.test(text)) issues.appliance = 'appliance';
  const customer = customerFrom(text, appliance);
  if (customer) patch.customer = customer;
  const complaint = complaintFrom(text);
  if (complaint) patch.complaint = complaint;
  for (const key of ['partsPaise', 'labourPaise', 'advancePaise']) {
    if (!parts[key]) continue;
    if(/\b(?:same|unchanged|no change)\b|वही|बदलना नहीं/iu.test(parts[key])) continue;
    const negativeAdvance = key === 'advancePaise' && /(?:nahi|nahin|not|none|no |नहीं|नही)/i.test(parts[key]);
    const zero = negativeAdvance || /^(?:zero|none|no\b|free\b|nil\b|nahi|नहीं|शून्य)/i.test(parts[key]);
    const value = zero ? { value: 0 } : moneyValue(parts[key]);
    if (value.error) issues[key] = value.error;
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
    } else if (field === 'customer' && safeNameAnswer(text)) {
      patch.customer = safeNameAnswer(text);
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
  const lower = simple(text), jobId = text.match(/\b(?:BK|B\s+K|bee\s+kay|job(?: number| id)?)[\s-]*(\d{4,})\b/i)?.[1];
  if (jobId) return state.jobs.filter(j => j.id === `BK-${jobId}`);
  const appliance = applianceFrom(text);
  let rows = [...state.jobs];
  const mentioned = state.jobs.filter(j => nameMentioned(text,j.customer));
  if (mentioned.length) rows = mentioned;
  else if (/\b(?:for|on|from|named|customer)\s+[\p{L}\p{M}]/iu.test(text) && !/\bfor (?:today|tomorrow|this|next|all)\b/i.test(text)) {
    const name = text.match(/\b(?:for|on|from|named|customer)\s+([\p{L}\p{M}]+)/iu)?.[1];
    if (name && !['the','a','repair','job'].includes(simple(name))) rows = [];
  }
  const subject=text.match(/^(?:collect|deliver)\s+([\p{L}\p{M}]+)/iu)?.[1]
    ?? text.match(/^([\p{L}\p{M}][\p{L}\p{M}\s'-]{0,45}?)\s+(?:paid|ne\s|ने\s)/iu)?.[1]
    ?? text.match(/\b(?:has|did)\s+([\p{L}\p{M}]+)\s+(?:paid|pay|receive)/iu)?.[1];
  if(subject && !['this','the','it','job','bk','b','remaining','full','i','we'].includes(simple(subject)) && !applianceFrom(subject)
      && !state.jobs.some(j=>nameMentioned(subject,j.customer))) rows=[];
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
  if(/\b(?:unpaid|owes?|outstanding|udhar)\b|उधार|बाकी पैसे/iu.test(lower)) rows=rows.filter(j=>totals(j).balance>0);
  rows.sort((a, b) => a.pickupDate.localeCompare(b.pickupDate));
  if (!rows.length) return { message: 'No matching saved jobs. Try a customer name, appliance or job ID.', hindi: 'कोई काम नहीं मिला। ग्राहक, उपकरण या जॉब नंबर बताइए।', level: 'info', view: [] };
  if (rows.length === 1) state.selectedJobId = rows[0].id;
  const summary = rows.slice(0, 4).map(j => `${j.id}, ${j.customer}, ${j.appliance}, ${j.status.toLowerCase()}, pickup ${dateLabel(j.pickupDate)}, recorded paid ${money(ledgerTotals(j).paid)}, expected balance ${money(totals(j).balance)}`).join('. ');
  return { message: `${rows.length} matching job${rows.length === 1 ? '' : 's'}. ${summary}${rows.length > 4 ? '. The rest are shown in the list.' : '.'}`,
    hindi: `${rows.length} काम मिले। ${rows.slice(0, 4).map(j => `${j.id}, ${j.customer}, ${j.appliance}, पिकअप ${dateLabel(j.pickupDate)}, बाकी अनुमान ${money(totals(j).balance)}`).join('। ')}`,
    level: 'info', view: rows.map(j => j.id) };
}
function statusFrom(text) {
  if (/\bcollect(?:ed)?\b|\bdeliver(?:ed)?\b|ले गए|दे दिया|ले गया/i.test(text)) return 'Collected';
  if (/ready|तैयार/i.test(text)) return 'Ready';
  if (/received|received again|वापस आया/i.test(text)) return 'Received';
  return null;
}
function startUpdate(state, job, status, text, now) {
  state.selectedJobId = job.id;
  state.draft = newDraft(job, now);
  if (status) state.draft.targetStatus = status;
  state.draft.creditAccepted=acceptsOutstanding(text);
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
  if (draftTotals(draft).balance < 0) return question(draft);
  if(draft.kind==='payment') return commitPayment(state,now);
  if(draft.targetStatus==='Collected' && draftTotals(draft).balance>0 && !draft.creditAccepted) return question(draft);
  let job;
  if (draft.kind === 'update') {
    const index = state.jobs.findIndex(j => j.id === draft.jobId);
    if (index < 0 || state.jobs[index].version !== draft.baseVersion) return { message: 'The saved job changed in another session. Find the job again before updating.', hindi: 'काम की जानकारी बदल गई है। फिर से काम खोलिए।', level: 'error' };
    const previous = state.jobs[index];
    job = { ...previous, ...draft.fields, status: draft.targetStatus ?? previous.status, version: previous.version + 1, updatedAt: now,
      history: [...previous.history, { at: now, action: 'Updated',
        before: Object.fromEntries([...REQUIRED,'status'].map(k => [k, previous[k]])),
        after: {...draft.fields,status:draft.targetStatus??previous.status},transcripts: draft.transcripts }].slice(-30) };
    state.jobs[index] = job;
  } else {
    job = { ...draft.fields, id: `BK-${state.nextJobNumber++}`, status: 'Received', version: 1,payments:[],
      createdAt: now, updatedAt: now, isSample: state.practice===true,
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
  if (/^(?:(?:please|ab)\s+)?(?:cancel|discard|radd|रद्द)(?:\s+(?:this|the|current|my|draft|card|payment|job|it|karo|kar do|करो|कर दो))*[.!।\s]*$/iu.test(lower)) {
    state.draft = null; state.pendingChoice = null; state.pendingQuery = null;
    return { message: 'Draft cancelled. Saved jobs were not changed.', hindi: 'ड्राफ्ट रद्द हुआ। पुराने काम नहीं बदले हैं।', level: 'info' };
  }
  if (/do not save|don'?t save|mat save|save mat|सेव मत|सेव नहीं/.test(lower)) {
    return { message: 'Draft kept. Nothing saved. Tell me a correction, or say cancel.', hindi: 'ड्राफ्ट रखा है, सेव नहीं किया। सुधार या रद्द बताइए।', level: 'info' };
  }
  const isConfirm = /^(?:confirm(?: this card| job| the card| the job| payment| collection)?|save(?: this card| this job| job| the job)?|yes(?:,? save(?: it| this card)?)?|haan(?:,? save(?: it)?)?|han|कन्फर्म(?: करो)?|पुष्टि(?: करो)?|सेव करो|सहेज दो|हाँ(?: सेव करो)?|हां(?: सेव करो)?)[.!।\s]*$/i.test(text);
  if (isConfirm) return commit(state, now, request);
  if(/^(?:do not|don'?t)\s+collect|^collect mat|^मत दो/iu.test(text)) {
    if(state.draft?.targetStatus==='Collected'){state.draft.targetStatus=null;state.draft.version++;delete state.draft.issues.collection;return question(state.draft);}
    return {message:'No collection was recorded.',hindi:'काम की डिलीवरी दर्ज नहीं हुई।',level:'info'};
  }
  const status = statusFrom(text);
  const isStatusCommand = status && /\b(?:mark|set|make|update|collect|deliver|kar do|kardo|karna)\b|करो|कर दें|करें|दे दो/.test(lower);
  const hasCorrection = /\b(?:change|correct|instead|actually|update|badlo|badal)\b|बदलो|बदलें|सुधार/.test(lower);
  const hasFields = Object.keys(segments(text)).length > 0;
  const isCreate = /\b(?:create|new job|new repair|add job|record a|naya|nayi)\b|नया काम|नया जॉब|दर्ज करो/.test(lower)
    || (!state.draft && !hasCorrection && !isStatusCommand && !isPaymentRequest(text) && !wantsCollection(text) && applianceFrom(text) && (hasFields || customerFrom(text) || complaintFrom(text)) && !/\b(?:find|show|which|what|pending|balance)\b|कौन|कितना|कितने|बाकी|दिखाओ/.test(lower));
  const personQuestion=text.match(/\b(?:has|did)\s+([\p{L}\p{M}]+)\s+(?:paid|pay|receive)/iu)?.[1];
  const scopedQuery=state.jobs.some(j=>nameMentioned(text,j.customer)) || /\b(?:BK|job)[\s-]*\d{4,}/iu.test(text)
    || applianceFrom(text) || personQuestion && !['i','we'].includes(simple(personQuestion))
    || /^[\p{L}\p{M}]+\s+ने\s/u.test(text)
    || /\b(?:for|from|by|customer)\s+[\p{L}\p{M}]/iu.test(text);
  if(!state.draft && !isCreate && !scopedQuery && isDailyReport(text)) return dailyReport(state,now);
  if(!isCreate && /^(?:find|show|which|what|how|list|search)\b|^(?:कौन|कितना|दिखाओ)/iu.test(text)) return queryResult(state,text,now);
  if(state.draft?.kind==='payment' && !isCreate) return revisePayment(state,text,now);
  if(state.draft?.targetStatus==='Collected' && acceptsOutstanding(text)) {
    state.draft.creditAccepted=true; state.draft.version++; delete state.draft.issues.collection;
    state.draft.transcripts.push(text); return question(state.draft);
  }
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
      if(choice.kind==='payment') return startPayment(state,candidates[0],choice.originalText,now);
      return startUpdate(state, candidates[0], choice.status, choice.originalText, now);
    }
    return { message: 'Which job? Say the appliance and job ID shown in the list.', hindi: 'कौन सा काम? उपकरण और जॉब नंबर बताइए।', level: 'clarify', view: choice.jobIds };
  }
  if(!isCreate && isPaymentRequest(text)) {
    if(paymentWasNotReceived(text)) return {message:'No payment recorded. Only record money after it has been received.',hindi:'कोई भुगतान दर्ज नहीं हुआ। पैसा मिलने के बाद ही दर्ज कीजिए।',level:'info'};
    const rows=paymentJobs(state,text);
    if(state.draft && !(state.draft.kind==='update' && state.draft.targetStatus==='Collected' && rows.length===1 && rows[0].id===state.draft.jobId))
      return {message:'Finish or cancel the current card before recording a payment.',hindi:'भुगतान दर्ज करने से पहले मौजूदा कार्ड कन्फर्म या रद्द कीजिए।',level:'clarify'};
    if(!rows.length) return {message:'Which saved job received this payment? Say the job ID or customer and appliance.',hindi:'यह भुगतान किस काम का है? जॉब नंबर या ग्राहक और उपकरण बताइए।',level:'clarify',view:[]};
    if(rows.length>1) {
      state.pendingChoice={kind:'payment',jobIds:rows.map(j=>j.id),originalText:text};
      return {message:'More than one job matches. Say the job ID before recording money.',hindi:'एक से ज्यादा काम मिले। भुगतान से पहले जॉब नंबर बताइए।',level:'clarify',view:rows.map(j=>j.id)};
    }
    return startPayment(state,rows[0],text,now);
  }
  if(isStatusCommand && state.draft) {
    return {message:'Finish or cancel the current card before changing a saved repair’s status.',hindi:'पुराने काम की स्थिति बदलने से पहले मौजूदा कार्ड कन्फर्म या रद्द कीजिए।',level:'clarify'};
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
  if (/\b(?:find|show|which|what|how|list|pending|balance|paid|payment|search|select|jobs|repairs|due|today|tomorrow)\b|कौन|कितना|दिखाओ|बाकी|आज|कल/.test(lower)) return queryResult(state, text, now);
  if (state.draft) return question(state.draft);
  return { message: 'Tell me a new repair, or ask about saved jobs. Try “Create a mixer repair for Seema…”', hindi: 'नया काम बताइए या पुराने काम पूछिए। जैसे, सीमा का मिक्सर ठीक करना है।', level: 'info' };
}

function nameMentioned(text,name) {
  const escaped=simple(name).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return new RegExp(`(?:^|[^\\p{L}\\p{M}\\d])${escaped}(?=$|[^\\p{L}\\p{M}\\d])`,'iu').test(simple(text));
}
function paymentJobs(state,text) {
  const rows=matchingJobs(state,text);
  if(!rows.length) return [];
  const named=state.jobs.some(j=>nameMentioned(text,j.customer));
  const numbered=/\b(?:BK|B\s+K|bee\s+kay|job(?: number| id)?)[\s-]*\d{4,}\b/iu.test(text);
  if(named || numbered || applianceFrom(text)) return rows;
  if(/\b(?:this job|this repair|that job|it)\b|इसी काम|इस काम/iu.test(text) && state.selectedJobId)
    return rows.filter(j=>j.id===state.selectedJobId);
  return [];
}
function paymentValue(text,job) {
  let clean=normalize(text).replace(/\b(?:BK|B\s+K|bee\s+kay|job(?: number| id)?)[\s-]*\d{4,}\b/giu,' ');
  if(job.customer) clean=clean.replace(new RegExp(job.customer.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu'),' ');
  const cue=/\b(?:payment(?: received)?(?: of)?|paid|received|receive|got|amount)\b|भुगतान|रकम|पैसे मिले/iu.exec(clean);
  const candidate=cue ? clean.slice(cue.index+cue[0].length) : clean;
  let value=moneyValue(candidate);
  if(value.error==='missing') value=moneyValue(clean);
  const full=/\b(?:full|remaining|rest|balance)\s+(?:payment|amount)|\bpay (?:the )?balance\b|पूरा भुगतान|बाकी भुगतान|बाकी पैसे/iu.test(text);
  if(full && value.error==='missing') return {value:totals(job).balance};
  if(full && value.value!==undefined && value.value!==totals(job).balance) return {error:'ambiguous_amount'};
  return value;
}
function startPayment(state,job,text,now) {
  if(totals(job).balance<=0) return {message:`${job.id} has no outstanding balance. No payment was recorded.`,hindi:`${job.id} में कोई रकम बाकी नहीं है। नया भुगतान दर्ज नहीं हुआ।`,level:'info',view:[job.id]};
  const value=paymentValue(text,job);
  state.selectedJobId=job.id;
  state.draft=newDraft(job,now);
  state.draft.kind='payment';
  state.draft.payment={amountPaise:value.value??null,method:paymentMethod(text)};
  state.draft.targetStatus=wantsCollection(text)?'Collected':null;
  state.draft.transcripts.push(text);
  if(value.error && value.error!=='missing') state.draft.issues.paymentAmountPaise=value.error;
  return paymentQuestion(state.draft);
}
function paymentQuestion(draft) {
  const amount=draft.payment?.amountPaise, balance=draftTotals(draft).balance;
  if(amount==null && !draft.issues.paymentAmountPaise) {
    draft.waiting='paymentAmountPaise';
    return {message:`How much money was actually received for ${draft.jobId}? ${money(balance)} is outstanding.`,
      hindi:`${draft.jobId} के लिए कितना पैसा मिला? ${money(balance)} बाकी हैं।`,level:'clarify'};
  }
  if(amount!=null && amount<=0) draft.issues.paymentAmountPaise='positive';
  if(amount>balance) draft.issues.paymentAmountPaise='exceeds_balance';
  const issue=draft.issues.paymentAmountPaise;
  if(issue) {
    draft.waiting='paymentAmountPaise';
    const question=issue==='exceeds_balance'
      ? [`The payment exceeds the outstanding ${money(balance)}. What amount was received for this job?`,`भुगतान बाकी ${money(balance)} से अधिक है। इस काम के लिए कितनी रकम मिली?`]
      : issue==='positive' || issue==='negative'
        ? ['A received payment must be greater than zero. What amount was received?','मिला भुगतान शून्य से ज्यादा होना चाहिए। कितनी रकम मिली?']
        : ['Please give one exact amount that was received.','मिली हुई रकम का एक सही आंकड़ा बताइए।'];
    return {message:question[0],hindi:question[1],level:'clarify'};
  }
  draft.waiting=null;
  return {message:paymentReadback(draft),hindi:paymentReadback(draft,'hi'),level:'confirm'};
}
function paymentReadback(draft,lang='en') {
  const p=draft.payment,t=draftTotals(draft);
  if(!p || p.amountPaise==null || Object.keys(draft.issues).length)
    return lang==='hi'?'भुगतान की रकम स्पष्ट कीजिए। अभी कुछ दर्ज नहीं हुआ।':'The payment amount needs clarification. Nothing has been recorded.';
  if(lang==='hi') return `${draft.jobId}, ${draft.fields.customer}: ${money(p.amountPaise)} का मिला भुगतान दर्ज होगा। तरीका ${p.method}। पहले बाकी ${money(t.balance)}, बाद में ${money(t.balance-p.amountPaise)}।${draft.targetStatus?' काम Collected होगा।':''} सही है तो कन्फर्म कहिए।`;
  return `Record a received payment of ${money(p.amountPaise)} for ${draft.jobId}, ${draft.fields.customer}. Method: ${p.method==='Unspecified'?'not specified':p.method}. Balance ${money(t.balance)} becomes ${money(t.balance-p.amountPaise)}.${draft.targetStatus?' Mark this job Collected at the same time.':''} Say “confirm payment”, correct it, or cancel. This is a record, not bank verification.`;
}
function revisePayment(state,text,now) {
  const draft=state.draft;
  if(paymentWasNotReceived(text)) {
    state.draft=null;
    return {message:'Payment card cancelled. No money was recorded.',hindi:'भुगतान कार्ड रद्द हुआ। कोई पैसा दर्ज नहीं हुआ।',level:'info'};
  }
  if(Object.keys(segments(text)).some(key=>REQUIRED.includes(key)) && !isPaymentRequest(text))
    return {message:'This card records a received payment. Cancel it before changing the repair estimate or customer details.',hindi:'यह मिला भुगतान दर्ज करने का कार्ड है। काम के विवरण बदलने से पहले इसे रद्द कीजिए।',level:'clarify'};
  const identity=/\b(?:BK|B\s+K|job|for|from|customer)\b|का|की|के/iu.test(text)
    || /^[\p{L}\p{M}]+\s+paid\b/iu.test(text);
  if(identity) {
    const rows=matchingJobs(state,text);
    if(!rows.some(j=>j.id===draft.jobId)) return {message:'This payment card belongs to a different job. Cancel it before choosing another job.',hindi:'यह भुगतान दूसरे काम का है। नया काम चुनने से पहले इसे रद्द कीजिए।',level:'clarify'};
  }
  const current={...draft.fields,payments:draft.existingPayments??[]};
  const value=paymentValue(text,current),method=paymentMethod(text);
  if(value.value!==undefined) {draft.payment.amountPaise=value.value;delete draft.issues.paymentAmountPaise;}
  else if(value.error!=='missing') draft.issues.paymentAmountPaise=value.error;
  if(method!=='Unspecified') draft.payment.method=method;
  if(wantsCollection(text)) draft.targetStatus='Collected';
  if(/keep (?:the )?repair open/iu.test(text)) draft.targetStatus=null;
  draft.version++; draft.transcripts.push(text);
  draft.transcripts=draft.transcripts.slice(-12);
  return paymentQuestion(draft);
}
function commitPayment(state,now) {
  const draft=state.draft,review=paymentQuestion(draft);
  if(review.level!=='confirm') return review;
  const index=state.jobs.findIndex(j=>j.id===draft.jobId);
  if(index<0 || state.jobs[index].version!==draft.baseVersion)
    return {message:'This job changed. Cancel this payment card, find the job and review it again.',hindi:'यह काम बदल गया है। भुगतान कार्ड रद्द करके फिर से काम खोलिए।',level:'error'};
  const before=state.jobs[index];
  const payment={id:id(),amountPaise:draft.payment.amountPaise,method:draft.payment.method,at:now};
  const job={...before,payments:[...(before.payments??[]),payment],
    status:draft.targetStatus??before.status,version:before.version+1,updatedAt:now};
  job.history=[...(before.history??[]),{at:now,action:'Payment recorded',paymentId:payment.id,
    amountPaise:payment.amountPaise,method:payment.method,balanceBefore:totals(before).balance,
    balanceAfter:totals(job).balance,transcripts:draft.transcripts}].slice(-30);
  state.jobs[index]=job; state.draft=null; state.pendingChoice=null; state.selectedJobId=job.id;
  return {message:`Recorded ${money(payment.amountPaise)} for ${job.id}. Balance due ${money(totals(job).balance)}.${job.status==='Collected'?' Collection recorded.':''}`,
    hindi:`${job.id} के लिए ${money(payment.amountPaise)} दर्ज हुए। बाकी ${money(totals(job).balance)}।`,level:'saved',committedJobId:job.id,view:[job.id],paymentId:payment.id};
}
function dailyReport(state,now) {
  const report=workshopSummary(state,now);
  return {message:`${report.practice?'Practice workshop. ':''}Today’s recorded receipts: ${money(report.recordedToday)}. Total outstanding: ${money(report.outstanding)}. ${report.active} active repairs; ${report.ready} ready; ${report.overdue} overdue. ${report.practice?'These figures are fictional practice records.':'Receipt amounts exclude fictional samples and are not profit or bank verification.'}`,
    hindi:`आज दर्ज रकम ${money(report.recordedToday)}। कुल बाकी ${money(report.outstanding)}। ${report.active} काम चल रहे, ${report.ready} तैयार, ${report.overdue} लेट। ${report.practice?'यह अभ्यास के काल्पनिक रिकॉर्ड हैं।':'नमूना भुगतान शामिल नहीं हैं।'}`,
    level:'info',report};
}
export class RequestConflictError extends Error {
  constructor(state) {super('This request ID was already used for a different instruction. Review the card and send a new request.');this.status=409;this.state=state;}
}

/** One turn returns a new state; storage commits this state and its receipt atomically. */
export function applyTurn(previous, request, now = new Date().toISOString()) {
  const text = normalize(request.text);
  if (!text || text.length > 1800) return { state: previous, result: { message: 'Please use a short repair description, up to 1,800 characters.', hindi: 'कृपया काम का छोटा विवरण बताइए।', level: 'error' } };
  const replay = previous.requests.find(r => r.id === request.requestId);
  const signature=requestSignature(request);
  if(replay?.signature && replay.signature!==signature) throw new RequestConflictError(previous);
  if (replay) return { state: previous, result: { ...replay.result, replayed: true } };
  const state = structuredClone(previous);
  state.schemaVersion=SCHEMA_VERSION;
  const result = route(state, text, now, request);
  state.revision++;
  state.events.unshift({ id: id(), at: now, text, reply: result.message, hindi: result.hindi ?? result.message,
    level: result.level, source: request.source ?? 'typed', committedJobId: result.committedJobId ?? null });
  state.events = state.events.slice(0, 80);
  state.requests.push({ id: request.requestId ?? id(), signature, result });
  state.requests = state.requests.slice(-160);
  return { state, result };
}
