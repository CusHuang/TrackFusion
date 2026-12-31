'use strict';
// Frame-accurate HUD while playing (v0.1.148): when A's movie plays on the original timeline (direct or continuous
// preview), requestVideoFrameCallback reports the media time of each frame actually presented. The HUD is drawn for
// that frame time instead of video.currentTime sampled on the next animation frame, which can run ahead of the picture.
// Paused, seeking, editing and segment-adapter playback keep the existing path; browsers without the API are unchanged.
const frameClockCore={
 // HUD time for a presented frame: media time minus the main video offset, kept inside the playable range.
 timeFor(mediaTime,offset,minimum,end){if(!Number.isFinite(mediaTime)||!Number.isFinite(offset))return null;const value=mediaTime-offset;return Math.max(minimum,Math.min(end,value));},
 // Draw at most ~31 times a second, so 60 fps movies draw every other presented frame (still a real frame time).
 due(now,last,interval=1000/31){return !Number.isFinite(last)||now-last>=interval-1;},
};
if(typeof module!=='undefined')module.exports=frameClockCore;
if(typeof document!=='undefined'&&new URLSearchParams(location.search).get('render')!=='export')(function(){
 const supported='requestVideoFrameCallback' in HTMLVideoElement.prototype;
 let video=null,handle=0,lastPaint=-Infinity,lastFrame=-Infinity,inFrame=false;
 window.trackFusionFrameClock={supported,frames:0,active:()=>active()};
 // Same condition continuous-preview.js uses to read A's clock from the movie itself.
 function eligible(){const s=sessions[0],v=s?.video;return !!(supported&&playing&&s.url&&v&&!(s.segmentedPreview&&s.previewAdapter?.mode!=='continuous'));}
 function active(){return eligible()&&performance.now()-lastFrame<250;}
 function onFrame(now,metadata){
  handle=0;if(!video)return;watch();
  if(!eligible()||video!==sessions[0].video)return;
  lastFrame=performance.now();window.trackFusionFrameClock.frames++;
  if(!frameClockCore.due(now,lastPaint))return;
  const frameT=frameClockCore.timeFor(metadata.mediaTime,mainVideoOffset(),minimumTime(),endTime());if(frameT===null)return;
  // Only the HUD sees the frame time; the playback clock (and video sync driven by it) is left untouched.
  const clock=t;lastPaint=now;t=frameT;inFrame=true;try{renderHUD();}finally{inFrame=false;t=clock;}
 }
 function watch(){
  const current=eligible()?sessions[0].video:null;
  if(current!==video){if(video&&handle)video.cancelVideoFrameCallback(handle);handle=0;video=current;}
  if(video&&!handle)handle=video.requestVideoFrameCallback(onFrame);
 }
 if(!supported)return;
 // While frames arrive, the animation-frame HUD paint in app.js is skipped; every other render (edits, seeks, pauses) passes.
 const renderBeforeFrameClock=renderHUD;renderHUD=function(...args){if(!inFrame&&active())return;return renderBeforeFrameClock(...args);};
 setInterval(watch,200);document.addEventListener('play',watch,true);
})();
