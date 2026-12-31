'use strict';
// Web full screen (v0.1.152, user request): the browser takes too much room, so the web app can show only the
// preview plus the play button and the draggable timeline. Built on the desktop "專注預覽" mode (panels hidden) and
// additionally hides the header and the rest of the controls. Uses the Fullscreen API where the browser has it
// (Windows / macOS / iPadOS Safari); iPhone Safari has no element full screen, so there it is a page-filling layout only.
(function(){
 const root=document.documentElement;if(!root.classList.contains('ipad-web'))return;
 const request=root.requestFullscreen||root.webkitRequestFullscreen,exitNative=document.exitFullscreen||document.webkitExitFullscreen;
 const nativeElement=()=>document.fullscreenElement||document.webkitFullscreenElement||null;
 let active=false,enteredFocus=false;
 const button=document.createElement('button');button.type='button';button.id='web-fullscreen';button.textContent='⛶ 全螢幕';button.title='全螢幕：只留畫面、播放與時間軸（Esc 離開）';
 const exitButton=document.createElement('button');exitButton.type='button';exitButton.id='web-fullscreen-exit';exitButton.textContent='✕ 離開全螢幕';
 function refit(){dispatchEvent(new Event('resize'));try{fitPreviews();}catch{}try{renderHUD();}catch{}}
 async function enter(){
  if(active)return;active=true;
  enteredFocus=typeof togglePreviewFocus==='function'&&typeof focusSnapshot!=='undefined'&&!focusSnapshot;
  if(enteredFocus)togglePreviewFocus(true);
  document.body.classList.add('web-fullscreen');
  if(request&&!nativeElement()){try{await request.call(root,{navigationUI:'hide'});}catch{}}
  requestAnimationFrame(refit);
 }
 function leave(){
  if(!active)return;active=false;
  document.body.classList.remove('web-fullscreen');
  if(enteredFocus&&typeof focusSnapshot!=='undefined'&&focusSnapshot)togglePreviewFocus(false);enteredFocus=false;
  if(nativeElement()&&exitNative){try{const result=exitNative.call(document);result?.catch?.(()=>{});}catch{}}
  requestAnimationFrame(refit);
 }
 button.onclick=()=>active?leave():enter();exitButton.onclick=leave;
 // Leaving the browser's own full screen (Esc, swipe, system gesture) also leaves this layout.
 for(const type of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(type,()=>{if(!nativeElement()&&active)leave();else requestAnimationFrame(refit);});
 // Esc without native full screen (iPhone, or a refused request). Capture first so 專注預覽's own Esc handler does not run alone.
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&active&&!nativeElement()){event.preventDefault();event.stopImmediatePropagation();leave();}},true);
 function place(){
  const playback=document.getElementById('persistent-playback')||document.querySelector('.transport');
  const head=document.querySelector('.preview-head');
  if(head&&!button.isConnected){const focus=document.getElementById('focus-preview');if(focus)focus.after(button);else head.append(button);}
  if(playback&&!exitButton.isConnected)playback.append(exitButton);
 }
 // Also offer it in the transport row, which stays visible: in full screen only play, the clock and the exit remain there.
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',place);else place();
 window.trackFusionWebFullscreen={enter,leave,active:()=>active};
})();
// Playback stall notice (v0.1.152): when 播放 is on but A's movie stops advancing (still buffering / decoding / reading
// from storage), say so instead of looking frozen, with the media state so a report can tell which one it was.
(function(){
 if(!document.documentElement.classList.contains('ipad-web'))return;
 let lastTime=NaN,since=0,notice=null;
 const state=v=>['無資料','只有資訊','目前影格','可播放一點','可流暢播放'][v.readyState]||v.readyState;
 function show(text){if(!notice){notice=document.createElement('div');notice.id='web-stall-notice';notice.setAttribute('role','status');document.body.append(notice);}notice.textContent=text;notice.hidden=false;}
 function hide(){if(notice)notice.hidden=true;}
 setInterval(()=>{
  const s=typeof sessions!=='undefined'?sessions[0]:null,v=s?.video;
  const target=typeof t==='number'?t+(s?.offset||0):NaN,inside=target>=0&&target<(v?.duration||Infinity);
  if(typeof playing==='undefined'||!playing||!v||!s.url||window.csvAlignmentHold||!inside||(s.segmentedPreview&&s.previewAdapter?.mode!=='continuous')){lastTime=NaN;since=0;hide();return;}
  const now=performance.now(),time=v.currentTime;
  if(time!==lastTime){lastTime=time;since=now;hide();return;}
  if(since&&now-since>2500)show(v.error?'影片無法播放（錯誤 '+v.error.code+'）':v.seeking?'影片跳轉中，請稍候…':v.paused?'影片被瀏覽器暫停，請再按一次播放':'影片讀取中，請稍候…（'+state(v)+'）');
 },500);
})();
