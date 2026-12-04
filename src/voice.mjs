export function speechSupport() {
  return { recognition: Boolean(window.SpeechRecognition || window.webkitSpeechRecognition), synthesis: 'speechSynthesis' in window };
}
export function startRecognition({ language = 'hi-IN', onStart, onPartial, onText, onError, onEnd }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) { onError('This browser does not support microphone dictation. Use Wispr Flow in the text box, or open Chrome.'); return null; }
  const recognition = new Recognition();
  recognition.lang = language;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  const finals=new Map();
  let failed=false,ended=false;
  recognition.onstart = () => onStart();
  recognition.onresult = event => {
    const partial=[];
    for (let i = 0; i < event.results.length; i++) {
      const result=event.results[i],item=result[0];
      if(result.isFinal) finals.set(i,{text:item.transcript,confidence:item.confidence});
      else partial.push(item.transcript);
    }
    onPartial([...finals.values()].map(x=>x.text).concat(partial).join(' ').trim());
  };
  recognition.onerror = event => {
    if(failed||ended)return;
    failed = true;
    const messages = {
      'not-allowed': 'Microphone access was not allowed. Enable it in your browser, or use Flow in the text box.',
      'service-not-allowed': 'Speech recognition is unavailable here. Use Flow dictation in the text box.',
      'audio-capture': 'No microphone was found. Check your device, or use the text box.',
      'network': 'Speech recognition could not connect. Retry online, or use Flow / text input.',
      'no-speech': 'I could not hear a complete phrase. Your card is kept. Please try again.',
      'aborted': 'Listening stopped. Your card is kept.',
    };
    onError(messages[event.error] ?? 'Speech recognition failed. Your card is kept. Please try a shorter phrase.');
  };
  recognition.onend = () => {
    if(ended)return;ended=true;onEnd();
    const items=[...finals.values()],finalText=items.map(x=>x.text).join(' ').trim();
    const scores=items.map(x=>x.confidence).filter(x=>Number.isFinite(x)&&x>0);
    const confidence=scores.length?Math.min(...scores):null;
    if(!failed&&finalText) onText(finalText,{confidence,needsReview:confidence!==null&&confidence<0.65});
    else if(!failed) onError('No speech was received. Try a shorter phrase; your card is kept.');
  };
  try { recognition.start(); } catch { onError('Microphone could not start. Retry, or use Flow in the text box.'); return null; }
  return recognition;
}
let speechEpoch=0;
export function stopSpeaking() { speechEpoch++;window.speechSynthesis?.cancel(); }
export function speak(text, language, onEnd = () => {}) {
  if (!window.speechSynthesis) { onEnd(); return false; }
  stopSpeaking();
  const epoch=speechEpoch;
  const utterance = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  const requested = language === 'hi' ? 'hi-IN' : 'en-IN';
  const voice = voices.find(v => v.lang === requested) ?? voices.find(v => v.lang.startsWith(language));
  if (language === 'hi' && !voice) { onEnd(); return false; }
  if (voice) utterance.voice = voice;
  utterance.lang = requested;
  utterance.rate = 0.94;
  utterance.onend = () => {if(epoch===speechEpoch)onEnd();};
  utterance.onerror = () => {if(epoch===speechEpoch)onEnd();};
  window.speechSynthesis.speak(utterance);
  return true;
}
