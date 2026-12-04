import { normalize, simple, segments, fieldSpans, title } from './language.mjs';

// Clause boundaries matter because browser dictation often omits punctuation.
const problemPatterns = [
  /(?:motor|blade|switch|wire|bearing|screen|compressor|fan|mixer|iron|fridge|cooler)\s+(?:(?:is|has)\s+)?(?:not\s+(?:working|running|starting|spinning|heating|cooling|turning(?:\s+on)?)|does\s+not\s+\w+|broken|damaged|making\s+(?:a\s+)?noise|overheating|leaking|nahi\s+\w+(?:\s+(?:raha|rahi|rahe|hai))?)/iu,
  /(?:not working|no power|no cooling|water leak(?:ing)?|broken switch|broken wire|motor failure|general service|routine service)/iu,
  /(?:मोटर|ब्लेड|स्विच|तार|पंखा|मिक्सर|इस्त्री)\s+(?:नहीं\s+\S+(?:\s+(?:रहा|रही|रहे|है))?|खराब(?:\s+है)?|आवाज़\s+\S+(?:\s+\S+)?)/u,
  /(?:चालू नहीं|काम नहीं|ठंडा नहीं|पानी टपक|खराब)[^,.।;]{0,24}/u,
];
const trim = text => text.replace(/^(?:(?:is|to|as|for|hai|है|को)\s+)+/iu,'').replace(/^["“'\s]+|["”',.;:!?।\s]+$/gu,'').trim();

function problemMatch(text) {
  return problemPatterns.map(pattern => pattern.exec(text)).filter(Boolean).sort((a,b)=>a.index-b.index)[0];
}
function stopAtBoundary(text, { appliance = false } = {}) {
  const boundaries = [text.search(/[,;:!?।]|\.(?:\s|$)/u)];
  const labels = fieldSpans(text);
  if(labels.length) boundaries.push(labels[0].index);
  const problem = problemMatch(text);
  if(problem) boundaries.push(problem.index);
  const transition = text.search(/\s+(?:whose|with\s+(?:a|the)|and\s+(?:his|her|the)\s+|ka\s+|ki\s+|के\s+|का\s+|की\s+)/iu);
  if(transition>=0) boundaries.push(transition);
  if(appliance) {
    const device = text.search(/\s+(?:appliance|device|mixer|fan|iron|fridge|washing machine|repair|job|मिक्सर|पंखा|इस्त्री|उपकरण)\b/iu);
    if(device>=0) boundaries.push(device);
  }
  const stop = Math.min(text.length,...boundaries.filter(n=>n>=0));
  return trim(text.slice(0,stop));
}
function validName(candidate) {
  candidate=candidate?.replace(/['’]s$/iu,'');
  if(!candidate || candidate.length>60 || candidate.split(/\s+/u).length>5) return null;
  if(!/^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]*$/u.test(candidate)) return null;
  if(/^(?:today|tomorrow|repair|pickup|confirm(?: this card)?|save|cancel|unknown|customer|the customer|name)$/iu.test(candidate)) return null;
  return title(candidate);
}
export function customerName(input) {
  const text=normalize(input), labelled=segments(text).customer;
  if(labelled) {
    const candidate=validName(stopAtBoundary(trim(labelled),{appliance:true}));
    if(candidate) return candidate;
  }
  const forMatch=/\bfor\s+/iu.exec(text);
  if(forMatch) {
    const candidate=validName(stopAtBoundary(text.slice(forMatch.index+forMatch[0].length),{appliance:true}));
    if(candidate) return candidate;
  }
  const englishPossessive=text.match(/^(?:(?:please|create|add|new|repair|job|a|an)\s+)*([\p{L}\p{M}][\p{L}\p{M}\s.'’-]{0,60}?)['’]s\s+/iu);
  if(englishPossessive) {
    const candidate=validName(trim(englishPossessive[1]));
    if(candidate)return candidate;
  }
  const possessive=text.match(/([\p{L}\p{M}][\p{L}\p{M}\s.'’-]{0,80}?)\s+(?:(?:ji|जी)\s+)?(?:ka|ki|ke|का|की|के)\s+/iu);
  if(possessive) {
    const cleaned=possessive[1].replace(/^(?:(?:create|add|record|new|repair|job|please|ek|naya|nayi|kaam|banao|एक|नया|नई|काम|बनाओ|दर्ज|करो)\s+)+/iu,'');
    const candidate=validName(trim(cleaned));
    if(candidate) return candidate;
  }
  return null;
}
export function problemDescription(input) {
  const text=normalize(input), labelled=segments(text).complaint;
  if(labelled) {
    const value=trim(labelled.split(/[.;।]/u)[0]);
    if(value.length>=2 && value.length<=180) return value;
  }
  const match=problemMatch(text);
  if(!match) return null;
  const spans=fieldSpans(text).filter(span=>span.index>match.index);
  const end=spans.length ? Math.min(match.index+match[0].length,spans[0].index) : match.index+match[0].length;
  return trim(text.slice(match.index,end));
}
export function safeNameAnswer(input) { return validName(trim(normalize(input))); }

