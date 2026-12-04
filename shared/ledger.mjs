import { money, normalize, simple, todayISO, dateLabel } from './language.mjs';

export const PAYMENT_METHODS=['Cash','UPI','Bank','Unspecified'];
export function paymentsTotal(job) { return (job?.payments??[]).reduce((sum,p)=>sum+p.amountPaise,0); }
export function ledgerTotals(job) {
  const estimate=(job?.partsPaise??0)+(job?.labourPaise??0);
  const paid=(job?.advancePaise??0)+paymentsTotal(job);
  return {estimate,paid,balance:estimate-paid};
}
export function paymentMethod(text) {
  if(/\b(?:upi|gpay|phonepe|paytm)\b|यूपीआई|यूपीआइ/iu.test(text)) return 'UPI';
  if(/\b(?:cash|nakad|naqad)\b|नकद|कैश/iu.test(text)) return 'Cash';
  if(/\b(?:bank|transfer|neft|imps)\b|बैंक/iu.test(text)) return 'Bank';
  return 'Unspecified';
}
export function isPaymentRequest(text) {
  return /\b(?:record|log|add|receive|received|got)\s+(?:a\s+|the\s+)?(?:payment|money|cash|balance)|\b(?:paid|payment received|full payment|remaining payment|balance payment)\b|\brecord\s+[\d₹]|\b(?:jama|bhugtan|diye)\b|\b(?:paise|rupaye|rupees)\s+(?:mile|mila|received)\b|भुगतान|पैसे मिले|रुपये मिले|रुपये दिए|जमा करो/iu.test(text);
}
export function paymentWasNotReceived(text) {
  return /\b(?:not received|not paid|hasn'?t paid|didn'?t pay|will pay|promised|baad mein|kal dega|nahi mila)\b|नहीं मिले|नहीं मिला|कल देगा|बाद में/iu.test(text);
}
export function wantsCollection(text) {
  if(/do not collect|don'?t collect|keep (?:the )?repair open|collect mat|मत दो/iu.test(text))return false;
  return /\b(?:collect|collected|delivered|deliver)\b|ले गया|ले गए|दे दिया/iu.test(text);
}
export function acceptsOutstanding(text) {
  return /(?:with|on|keep|leave)\s+(?:the\s+)?(?:unpaid|outstanding|balance due|credit)|\bon credit\b|\budhar\b|उधार|बाकी रहने/iu.test(text);
}
export function isDailyReport(text) {
  const t=simple(text);
  return /\b(?:summary|report|hisaab|hisab)\b|हिसाब|रिपोर्ट/iu.test(t)
    || /(?:how much|kitna|कितना).*(?:receive|received|paid|cash|paisa|paise|मिला|मिले|पैसा)/iu.test(t);
}
export function workshopSummary(state,now=new Date().toISOString()) {
  const today=todayISO(now), jobs=state.jobs??[];
  const recordedJobs=state.practice?jobs:jobs.filter(j=>!j.isSample);
  const active=jobs.filter(j=>j.status!=='Collected');
  const todayPayments=[];
  for(const job of recordedJobs) {
    if(job.advancePaise>0 && todayISO(job.createdAt)===today)
      todayPayments.push({id:`${job.id}-advance`,jobId:job.id,customer:job.customer,
        amountPaise:job.advancePaise,method:'Advance',at:job.createdAt});
    for(const payment of job.payments??[]) if(todayISO(payment.at)===today)
      todayPayments.push({...payment,jobId:job.id,customer:job.customer});
  }
  return {today,practice:state.practice===true,active:active.length,ready:active.filter(j=>j.status==='Ready').length,
    overdue:active.filter(j=>j.pickupDate<today).length,
    dueToday:active.filter(j=>j.pickupDate===today).length,
    outstanding:recordedJobs.reduce((sum,j)=>sum+ledgerTotals(j).balance,0),
    recordedToday:todayPayments.reduce((sum,p)=>sum+p.amountPaise,0),
    todayPayments:todayPayments.sort((a,b)=>b.at.localeCompare(a.at)),
    sampleCount:jobs.filter(j=>j.isSample).length};
}
export function receiptText(job,profile='BoloKaam repair workshop') {
  const shopName=typeof profile==='string'?profile:profile?.name??'BoloKaam repair workshop';
  const t=ledgerTotals(job);
  return [shopName,...typeof profile==='object'?[profile.city,profile.contact].filter(Boolean):[],`Repair card ${job.id}`,`${job.customer} · ${job.appliance}`,
    job.complaint,`Status: ${job.status}`,`Pickup: ${dateLabel(job.pickupDate)}`,
    `Parts: ${money(job.partsPaise)} · Labour: ${money(job.labourPaise)}`,
    `Estimate: ${money(t.estimate)}`,`Recorded paid: ${money(t.paid)}`,
    `Balance due: ${money(t.balance)}`,
    'Repair estimate and user-recorded payments; not a tax invoice or bank verification.'
  ].join('\n');
}
export function requestSignature(request) {
  return JSON.stringify({operation:'turn',text:normalize(request.text),draftId:request.draftId??null,
    draftVersion:request.draftVersion??null});
}
