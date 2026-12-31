'use strict';
// Web export for Windows / macOS browsers (v0.1.150; iPad / iPhone never load this path: html.web-desktop is unset there).
// A browser has no ffmpeg and cannot capture an off-screen page frame by frame, so the web app records the A preview
// itself: the preview is staged to fill the window, the tab is captured (getDisplayMedia, "this tab") and cropped to
// the preview (Region Capture), and the chosen range plays once at 1x while MediaRecorder writes MP4 (WebM if the
// browser cannot record MP4). Video, HUD and audio come out exactly as previewed; the file goes to Downloads.
(()=>{
 const ipad=window.trackFusionIPad;
 if(!ipad?.web||ipad.isExportRender||!document.documentElement.classList.contains('web-desktop'))return;
 const say=(zh,en)=>typeof uiLanguage!=='undefined'&&uiLanguage==='en'?en:zh;
 let active=null,lastDownload=null;
 const MIMES=['video/mp4;codecs=avc3.640033,mp4a.40.2','video/mp4;codecs=avc3.4d0033,mp4a.40.2','video/mp4;codecs=avc1.640033,mp4a.40.2','video/mp4;codecs=avc1.4d0033,mp4a.40.2','video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
 const pickMime=()=>MIMES.find(type=>{try{return MediaRecorder.isTypeSupported(type);}catch{return false;}})||'';
 const supported=()=>!!(navigator.mediaDevices?.getDisplayMedia&&window.MediaRecorder&&window.CropTarget&&pickMime());
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 const stamp=seconds=>{const m=Math.floor(seconds/60),s=Math.floor(seconds%60);return String(m).padStart(2,'0')+'m'+String(s).padStart(2,'0')+'s';};
 // Fill the window with the A preview at the video's aspect ratio (the bigger it is, the sharper the recording).
 function stage(screen,aspect){
  const vw=innerWidth,vh=innerHeight;let w=vw,h=vw/aspect;if(h>vh){h=vh;w=vh*aspect;}
  w=Math.floor(w);h=Math.floor(h);const left=Math.floor((vw-w)/2),top=Math.floor((vh-h)/2);
  screen.dataset.webExport='1';
  const style=document.createElement('style');style.id='web-export-stage';
  style.textContent=`body.web-exporting::before{content:'';position:fixed;inset:0;background:#000;z-index:2147482400}
body.web-exporting [data-web-export="1"]{position:fixed!important;left:${left}px!important;top:${top}px!important;width:${w}px!important;height:${h}px!important;max-width:none!important;max-height:none!important;margin:0!important;border:0!important;border-radius:0!important;transform:none!important;z-index:2147482500!important;background:#000!important;aspect-ratio:auto!important}
body.web-exporting [data-web-export="1"] :is(.empty,.screen-tag,.alignment-guides,.resize-handle){display:none!important}
body.web-exporting [data-web-export="1"]::before,body.web-exporting [data-web-export="1"]::after{display:none!important}
body.web-exporting .hud{outline:none!important}
body.web-exporting :is(#web-update-notice,#web-install-notice,.workflow-toast){display:none!important}`;
  document.head.append(style);document.body.classList.add('web-exporting');
  if(typeof selected!=='undefined')selected=null;
  const clean=document.getElementById('clean'),wasClean=clean?.checked;if(clean&&!clean.checked){clean.checked=true;document.getElementById('screens')?.classList.add('clean');}
  dispatchEvent(new Event('resize'));
  return ()=>{style.remove();document.body.classList.remove('web-exporting');delete screen.dataset.webExport;if(clean&&!wasClean){clean.checked=false;document.getElementById('screens')?.classList.remove('clean');}dispatchEvent(new Event('resize'));try{renderHUD();}catch{}};
 }
 function setPlaying(on){
  playing=on;const button=document.getElementById('play');if(button)button.textContent=on?'Ⅱ 暫停':'▶ 播放';
  if(typeof last!=='undefined')last=performance.now();
  try{syncVideos(true);}catch{}if(!on)sessions.forEach(s=>s.video?.pause());
 }
 async function seek(session,videoTime){
  setPlaying(false);t=videoTime-session.offset;
  const video=session.video,done=new Promise(resolve=>{const finish=()=>{video.removeEventListener('seeked',finish);resolve();};video.addEventListener('seeked',finish);setTimeout(finish,4000);});
  video.currentTime=Math.max(0,videoTime);try{updateClock();}catch{}try{renderHUD();}catch{}
  await done;await frame();
 }
 async function exportVideo(request,{progress}){
  if(active)throw Error(say('已經在輸出中。','An export is already running.'));
  if(!supported())throw Error(say('這個瀏覽器不能錄製輸出，請用最新版 Chrome 或 Edge。','This browser cannot record exports. Use the latest Chrome or Edge.'));
  const session=sessions[0],video=session?.video,screen=video?.closest('.screen');
  if(!video||!screen||!(video.duration>0))throw Error(say('請先匯入影片。','Import a video first.'));
  const start=Math.max(0,Number(request.start)||0),end=Math.min(video.duration,Number(request.end)||0);if(!(end>start))throw Error(say('輸出範圍無效。','Invalid export range.'));
  const fps=/^\d+$/.test(String(request.frameRate))?Math.min(60,Math.max(24,Number(request.frameRate))):60;
  const job=active={cancelled:false,stream:null,recorder:null};
  const title=document.title;let unstage=null,onKey=null;
  try{
   let stream;
   try{stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:fps,max:fps},width:{ideal:3840},height:{ideal:2160}},audio:{suppressLocalAudioPlayback:false},preferCurrentTab:true,selfBrowserSurface:'include',surfaceSwitching:'exclude',systemAudio:'exclude',monitorTypeSurfaces:'exclude'});}
   catch{throw Error(say('沒有取得分頁分享，已取消輸出。','Tab sharing was not allowed; export cancelled.'));}
   job.stream=stream;const track=stream.getVideoTracks()[0];
   if(track.getSettings().displaySurface&&track.getSettings().displaySurface!=='browser')throw Error(say('請選擇分享「這個分頁」。','Choose to share this tab.'));
   if(job.cancelled)throw Error('cancelled');
   onKey=event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();job.cancelled=true;}};addEventListener('keydown',onKey,true);
   unstage=stage(screen,(video.videoWidth||16)/(video.videoHeight||9));
   await frame();try{renderHUD();}catch{}
   await track.cropTo(await CropTarget.fromElement(screen));
   track.addEventListener('ended',()=>{job.cancelled=true;});
   await seek(session,start);await wait(300);
   const mimeType=pickMime(),settings=track.getSettings(),pixels=(settings.width||1920)*(settings.height||1080);
   const recorder=job.recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:Math.round(Math.min(40e6,Math.max(8e6,pixels*fps*0.12))),audioBitsPerSecond:192000});
   const chunks=[];recorder.ondataavailable=event=>{if(event.data?.size)chunks.push(event.data);};
   const stopped=new Promise(resolve=>{recorder.onstop=resolve;});
   recorder.start(1000);setPlaying(true);
   let lastPercent=-1;
   while(!job.cancelled){
    const now=video.currentTime,percent=Math.max(0,Math.min(100,Math.floor((now-start)/(end-start)*100)));
    if(percent!==lastPercent){lastPercent=percent;progress?.({percent});document.title=say('輸出中 ','Exporting ')+percent+'% · Esc '+say('取消','cancels');}
    if(now>=end-.5/fps||video.ended||(!playing&&now>start+.5))break;
    await wait(15);
   }
   setPlaying(false);if(recorder.state!=='inactive')recorder.stop();await stopped;
   if(job.cancelled)throw Error(say('已取消輸出。','Export cancelled.'));
   const type=recorder.mimeType||mimeType,ext=/mp4/.test(type)?'mp4':'webm',base=String(session.name||'TrackFusion').replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|]+/g,'_')||'TrackFusion';
   const name=`${base}-TrackFusion-${stamp(start)}-${stamp(end)}.${ext}`,blob=new Blob(chunks,{type:type.split(';')[0]});
   if(lastDownload)URL.revokeObjectURL(lastDownload.url);lastDownload={url:URL.createObjectURL(blob),name};download();
   progress?.({percent:100});
   return {name,file:'',where:say('瀏覽器的下載資料夾','your Downloads folder'),bytes:blob.size,type:ext};
  }finally{
   if(onKey)removeEventListener('keydown',onKey,true);
   try{if(job.recorder&&job.recorder.state!=='inactive')job.recorder.stop();}catch{}
   job.stream?.getTracks().forEach(track=>track.stop());
   if(playing)setPlaying(false);unstage?.();document.title=title;active=null;
  }
 }
 function download(){if(!lastDownload)throw Error(say('還沒有輸出的影片。','Nothing exported yet.'));const a=document.createElement('a');a.href=lastDownload.url;a.download=lastDownload.name;document.body.append(a);a.click();a.remove();return true;}
 exportVideo.cancel=()=>{if(active)active.cancelled=true;};
 exportVideo.reveal=async()=>download();
 exportVideo.supported=supported;
 window.trackFusionIPadExport=exportVideo;
 // Desktop wording that does not fit the browser: the output-folder button re-downloads, and the button says what happens.
 addEventListener('load',()=>{
  const mp4=document.getElementById('export-mp4');if(mp4){mp4.title=say('以 1 倍速播放選取範圍並錄成影片（含儀表與聲音），完成後存到下載資料夾。','Plays the range once at 1x and records it with the HUD and sound into Downloads.');}
  if(!supported()&&mp4){mp4.disabled=true;mp4.title=say('這個瀏覽器不能錄製輸出，請用最新版 Chrome 或 Edge。','Use the latest Chrome or Edge to export.');}
 });
})();
