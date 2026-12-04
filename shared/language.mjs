/** Small, explicit English/Hindi grammar. It does not pretend to be an LLM. */
const english = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};
const hindi = {
  shunya: 0, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5,
  panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10,
  gyarah: 11, gyara: 11, barah: 12, bara: 12, terah: 13, chaudah: 14,
  pandrah: 15, pandra: 15, solah: 16, satrah: 17, atharah: 18,
  unnis: 19, bees: 20, ikkis: 21, bais: 22, teis: 23, chaubis: 24,
  pachis: 25, chabbis: 26, sattais: 27, atthais: 28, untis: 29,
  tees: 30, ikattis: 31, chalis: 40, chaalis: 40, pachas: 50,
  saath: 60, sattar: 70, assi: 80, nabbe: 90,
  'शून्य': 0, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5,
  'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  'ग्यारह': 11, 'बारह': 12, 'तेरह': 13, 'चौदह': 14, 'पंद्रह': 15,
  'सोलह': 16, 'सत्रह': 17, 'अठारह': 18, 'उन्नीस': 19, 'बीस': 20,
  'इक्कीस': 21, 'बाईस': 22, 'तेईस': 23, 'चौबीस': 24, 'पच्चीस': 25,
  'छब्बीस': 26, 'सत्ताईस': 27, 'अट्ठाईस': 28, 'उनतीस': 29,
  'तीस': 30, 'इकतीस': 31, 'चालीस': 40, 'पचास': 50, 'साठ': 60,
  'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
};
const units = { hundred: 100, sau: 100, 'सौ': 100, thousand: 1000, hazar: 1000,
  hazaar: 1000, 'हजार': 1000, 'हज़ार': 1000, lakh: 100000, lac: 100000, 'लाख': 100000 };
export function normalize(input) {
  return String(input ?? '').normalize('NFKC')
    .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)))
    .replace(/(?<=\d),(?=\d)/g, '').replace(/[’‘]/g, "'").replace(/[–—]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
export function simple(input) { return normalize(input).toLocaleLowerCase('en-IN'); }
export function numberValue(input) {
  let text = simple(input).replace(/₹/g, '').replace(/-/g, ' ');
  text = text.replace(/^(?:is|to|are|was|of|cost|estimate|received|received as|rupees?|rs\.?|का|है|को)\s+/i, '');
  if (/^(minus|negative|माइनस)\s+/.test(text)) return { error: 'negative' };
  if (/^-\s*\d/.test(simple(input))) return { error: 'negative' };
  const tokens = text.split(/[\s,;:]+/).filter(Boolean);
  const digitWords=text.split(/\b(?:rupees?|rupaye|rs)\b|रुपये|रुपए/iu)[0].trim().split(/\s+/u);
  if(digitWords.length>=2 && digitWords.length<=8 && digitWords.every(w=>
    /^\d$/u.test(w) || (english[w]??hindi[w])>=0 && (english[w]??hindi[w])<=9)) {
    return {value:Number(digitWords.map(w=>/^\d$/u.test(w)?w:String(english[w]??hindi[w])).join(''))};
  }
  let total = 0, current = 0, found = false, started = false, count = 0;
  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i].replace(/[.!?]+$/, '');
    if (word === 'and' || word === 'aur' || word === 'और') { if (started) continue; }
    let value = english[word] ?? hindi[word];
    if (/^\d+(?:\.\d{1,2})?$/.test(word)) value = Number(word);
    if (word === 'dedh' || word === 'डेढ़') value = 1.5;
    if (word === 'dhai' || word === 'ढाई') value = 2.5;
    if (value !== undefined) { current += value; found = true; started = true; count++; continue; }
    if (units[word]) {
      const scale = units[word];
      current = (current || 1) * scale;
      if (scale >= 1000) { total += current; current = 0; }
      found = true; started = true; continue;
    }
    if (word === 'rupees' || word === 'rupee' || word === 'rupaye' || word === 'rupe' || word === 'रुपये' || word === 'रुपए') {
      if (!started) continue;
      const rest = tokens.slice(i + 1).join(' ');
      const paise = rest.match(/^(\d{1,2})\s+(?:paise|paisa|पैसे)/);
      if (paise) return { value: total + current + Number(paise[1]) / 100 };
      break;
    }
    if (started) break;
    if (i > 3) break;
  }
  return found && count < 12 ? { value: total + current } : { error: 'missing' };
}
export function moneyValue(input) {
  let text = normalize(input);
  if (/(?<!\d)[-−]\s*(?:₹\s*)?\d|\b(?:minus|negative)\b|माइनस/iu.test(text)) return { error: 'negative' };
  if (/\b(?:or|ya)\b|या|\d\s*[-–]\s*\d/iu.test(text)) return { error: 'ambiguous_amount' };
  const correction = [...text.matchAll(/\b(?:actually|sorry|instead)\b|असल में/giu)].at(-1);
  if(correction) text=text.slice(correction.index+correction[0].length).trim();
  const result = numberValue(text);
  if (result.error) return result;
  const paise = Math.round(result.value * 100);
  if (!Number.isSafeInteger(paise) || paise < 0 || paise > 100000000) return { error: 'range' };
  return { value: paise };
}
export function money(paise) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 ? 2 : 0 }).format((paise || 0) / 100);
}
export function todayISO(now = new Date().toISOString()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(now));
  const get = type => parts.find(p => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function addDays(day, count) { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + count); return d.toISOString().slice(0, 10); }
export function dateLabel(day) {
  if (!day) return 'Not set';
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
}
const months = [
  ['january', 'jan', 'जनवरी'], ['february', 'feb', 'फरवरी'], ['march', 'mar', 'मार्च'],
  ['april', 'apr', 'अप्रैल'], ['may', 'मई'], ['june', 'jun', 'जून'], ['july', 'jul', 'जुलाई'],
  ['august', 'aug', 'अगस्त'], ['september', 'sep', 'sept', 'सितंबर'], ['october', 'oct', 'अक्टूबर'],
  ['november', 'nov', 'नवंबर', 'नवम्बर'], ['december', 'dec', 'दिसंबर', 'दिसम्बर'],
];
function calendarDate(year, month, day) {
  const d = new Date(Date.UTC(year, month - 1, day, 12));
  if (year < 2020 || year > 2100 || d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return { error: 'invalid_date' };
  return { value: d.toISOString().slice(0, 10) };
}
export function parseDate(input, now) {
  const text = simple(input), today = todayISO(now);
  if (/\bkal\b|कल/.test(text)) return { error: 'ambiguous_date' };
  if (/day after tomorrow|parson|परसों/.test(text)) return { value: addDays(today, 2) };
  if (/\btomorrow\b|अगले दिन/.test(text)) return { value: addDays(today, 1) };
  if (/\btoday\b|\baaj\b|आज/.test(text)) return { value: today };
  let match = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (match) return calendarDate(+match[1], +match[2], +match[3]);
  match = text.match(/\b(\d{1,2})[\/-](\d{1,2})[\/-](20\d{2})\b/);
  if (match) return calendarDate(+match[3], +match[2], +match[1]);
  for (let m = 0; m < months.length; m++) {
    for (const name of months[m]) {
      const index = text.indexOf(name);
      if (index < 0) continue;
      const before = text.slice(0, index).replace(/(?:st|nd|rd|th)\s*$/, '').trim();
      const after = text.slice(index + name.length).trim();
      const dayTokens = before.split(/\s+/).slice(-3).join(' ');
      const day = numberValue(dayTokens);
      const year = after.match(/\b(20\d{2})\b/)?.[1] ?? today.slice(0, 4);
      if (day.value > 0 && day.value <= 31) return calendarDate(+year, m + 1, day.value);
      const afterDay = numberValue(after);
      if (afterDay.value > 0 && afterDay.value <= 31) return calendarDate(+year, m + 1, afterDay.value);
    }
  }
  const weekdays = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const day = weekdays.findIndex(v => text.includes(v));
  if (day >= 0) {
    if (/\bnext\b/.test(text)) return { error: 'ambiguous_date' };
    const current = new Date(`${today}T12:00:00Z`).getUTCDay();
    return { value: addDays(today, (day - current + 7) % 7) };
  }
  return { error: 'missing_date' };
}
export const APPLIANCES = [
  ['washing machine', /washing\s*machine|वॉशिंग मशीन/iu], ['water pump', /water\s*pump|पानी का पंप/iu],
  ['mixer', /\bmixer\b|मिक्सर/iu], ['fan', /\bfan\b|पंखा|पंखे/iu],
  ['iron', /\biron\b|इस्त्री|प्रेस/iu], ['fridge', /\bfridge\b|\brefrigerator\b|फ्रिज/iu],
  ['microwave', /\bmicrowave\b|माइक्रोवेव/iu], ['television', /\btelevision\b|\btv\b|टीवी/iu],
  ['phone', /\bphone\b|\bmobile\b|मोबाइल|फोन/iu], ['cooler', /\bcooler\b|कूलर/iu],
];
export function applianceFrom(text) { return APPLIANCES.find(([, re]) => re.test(text))?.[0] ?? null; }
export function title(text) { return normalize(text).replace(/\b\p{L}/gu, c => c.toUpperCase()); }
export const FIELDS = {
  customer: /\b(?:customer name|customer|name)\b|ग्राहक का नाम|ग्राहक|नाम/giu,
  appliance: /\b(?:appliance|device)\b|उपकरण/giu,
  complaint: /\b(?:complaint|problem|issue)\b|समस्या|दिक्कत/giu,
  partsPaise: /\b(?:parts?(?: estimate| cost)?|spares?)\b|पार्ट्स|पार्ट|पुर्जे/giu,
  labourPaise: /\b(?:labour|labor|mazdoori|mehnat)(?: estimate| cost)?\b|मजदूरी|मेहनताना|लेबर/giu,
  advancePaise: /\b(?:advance(?: received)?|deposit|paid|payment received)\b|एडवांस|अग्रिम/giu,
  pickupDate: /\b(?:pickup(?: date)?|pick up(?: date)?|due(?: date)?|delivery(?: date)?|promise(?:d)?(?: on| for| by)?)\b|पिकअप|तारीख|ले जाने की तारीख/giu,
  totalPaise: /\b(?:total(?: estimate)?|all inclusive)\b|कुल/giu,
};
export function fieldSpans(input) {
  const text = normalize(input);
  const labels = [];
  for (const [key, re] of Object.entries(FIELDS)) {
    re.lastIndex = 0;
    for (const match of text.matchAll(re)) labels.push({ key, index: match.index, end: match.index + match[0].length });
  }
  labels.sort((a, b) => a.index - b.index || b.end - a.end);
  const clean=[];
  for(const label of labels) if(!clean.length || label.index>=clean.at(-1).end) clean.push(label);
  return clean;
}
export function segments(input) {
  const text=normalize(input), labels=fieldSpans(text), result={};
  labels.forEach((label, i) => {
    const end = labels[i + 1]?.index ?? text.length;
    result[label.key] = text.slice(label.end, end).replace(/^[\s,:=]+/, '').trim();
  });
  return result;
}
