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
  let finalText = '', finished = false;
  recognition.onstart = () => onStart();
  recognition.onresult = event => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (event.results[i].isFinal) finalText += `${event.results[i][0].transcript} `;
      else interim += event.results[i][0].transcript;
    }
    onPartial((finalText + interim).trim());
  };
  recognition.onerror = event => {
    finished = true;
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
  recognition.onend = () => { onEnd(); if (!finished && finalText.trim()) onText(finalText.trim()); else if (!finished) onError('No speech was received. Try a shorter phrase; your card is kept.'); };
  try { recognition.start(); } catch { onError('Microphone could not start. Retry, or use Flow in the text box.'); return null; }
  return recognition;
}
export function stopSpeaking() { window.speechSynthesis?.cancel(); }
export function speak(text, language, onEnd = () => {}) {
  if (!window.speechSynthesis) { onEnd(); return false; }
  stopSpeaking();
  const utterance = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  const requested = language === 'hi' ? 'hi-IN' : 'en-IN';
  const voice = voices.find(v => v.lang === requested) ?? voices.find(v => v.lang.startsWith(language));
  if (language === 'hi' && !voice) { onEnd(); return false; }
  if (voice) utterance.voice = voice;
  utterance.lang = requested;
  utterance.rate = 0.94;
  utterance.onend = onEnd;
  utterance.onerror = onEnd;
  window.speechSynthesis.speak(utterance);
  return true;
}
