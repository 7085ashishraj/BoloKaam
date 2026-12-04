import test from 'node:test';
import assert from 'node:assert/strict';
import {startRecognition,speak,stopSpeaking} from '../src/voice.mjs';
function fixture(t){
  const original=globalThis.window;let instance;
  class Recognition{constructor(){instance=this;}start(){}stop(){}abort(){}}
  globalThis.window={SpeechRecognition:Recognition};
  t.after(()=>{globalThis.window=original;});
  const output={text:[],errors:[],partial:[],ends:0};
  startRecognition({onStart(){},onPartial:t=>output.partial.push(t),onText:(t,m)=>output.text.push({text:t,...m}),
    onError:e=>output.errors.push(e),onEnd:()=>output.ends++});
  return {instance,output};
}
function result(text,confidence=0.9,final=true){return Object.assign([{transcript:text,confidence}],{isFinal:final});}
test('repeated final speech events are delivered once without duplicated money',t=>{
  const {instance,output}=fixture(t),event={resultIndex:0,results:[result('parts 1200')]};
  instance.onresult(event);instance.onresult(event);instance.onend();instance.onend();
  assert.equal(output.text.length,1);assert.equal(output.text[0].text,'parts 1200');assert.equal(output.ends,1);
});
test('low recognition confidence asks the UI to review the transcript',t=>{
  const {instance,output}=fixture(t);
  instance.onresult({resultIndex:0,results:[result('payment 900',0.4)]});instance.onend();
  assert.equal(output.text[0].needsReview,true);
});
test('interim speech is never submitted as a complete instruction',t=>{
  const {instance,output}=fixture(t);
  instance.onresult({resultIndex:0,results:[result('confirm',0,false)]});instance.onend();
  assert.equal(output.text.length,0);assert.equal(output.errors.length,1);
});
test('a microphone error keeps incomplete speech from being submitted',t=>{
  const {instance,output}=fixture(t);
  instance.onresult({resultIndex:0,results:[result('payment 900')]});instance.onerror({error:'network'});instance.onend();
  assert.equal(output.text.length,0);assert.match(output.errors[0],/connect/);
});
test('cancellation callbacks from an old spoken reply cannot finish a newer reply',t=>{
  const oldWindow=globalThis.window,oldUtterance=globalThis.SpeechSynthesisUtterance,spoken=[];
  globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  globalThis.window={speechSynthesis:{cancel(){},getVoices(){return[];},speak(v){spoken.push(v);}}};
  t.after(()=>{stopSpeaking();globalThis.window=oldWindow;globalThis.SpeechSynthesisUtterance=oldUtterance;});
  let oldEnded=0,newEnded=0;
  speak('Old reply','en',()=>oldEnded++);speak('New reply','en',()=>newEnded++);
  spoken[0].onerror();assert.equal(oldEnded,0);assert.equal(newEnded,0);
  spoken[1].onend();assert.equal(newEnded,1);
});
