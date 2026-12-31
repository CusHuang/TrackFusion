'use strict';
// Explicit loading feedback follows the newest requested original-video time.
function renderPreviewLoadingNotice(notice,seconds,message){
 const en=document.documentElement.lang==='en';
 notice.setAttribute('data-literal','');notice.setAttribute('aria-live','polite');
 notice.dataset.loadingTime=String(Number.isFinite(seconds)?seconds:0);
 notice.dataset.failed=message?'true':'false';
 notice.replaceChildren();
 const title=document.createElement('strong'),detail=document.createElement('small');
 title.textContent=message||(en?'PRELOADING PREVIEW':'\u9810\u8f09\u4e2d');
 detail.textContent=message?'':(en?'Seeking to ':'\u6b63\u5728\u6e96\u5099\u9810\u89bd\u4f4d\u7f6e ')+format(Number(notice.dataset.loadingTime))+(en?' - you can keep seeking':'\uff0c\u53ef\u7e7c\u7e8c\u62d6\u66f3');
 notice.append(title,detail);notice.hidden=false;
}

// Keep the rest of the editor on the original movie's clock while the video
// element plays small, independently cached H.264 preview windows.
function makeSegmentedPreview(result){return result.segmented?{id:result.id,duration:result.duration,backend:result.previewBackend,fragmented:!!result.fragmented,segmentSeconds:result.segmentSeconds||8,current:{url:result.url,...result.segment},desiredTime:result.segment.start,lastTime:result.segment.start,wantPlay:false,ready:new Map()}:null;}
function installSegmentedPreview(s,video){
 const state=s.segmentedPreview;if(!state||!video||!window.apexDesktop?.prepareVideoSegment)return;
 if(!(state.ready instanceof Map))state.ready=new Map();
 const descriptor=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime'),nativePlay=HTMLMediaElement.prototype.play,nativePause=HTMLMediaElement.prototype.pause;
 let disposed=false,loading=true,pendingIndex=null,requestVersion=0;
 const screen=video.closest('.screen'),notice=document.createElement('div');notice.className='preview-seek-status';notice.setAttribute('role','status');notice.textContent='正在載入此位置…';screen?.append(notice);
 const tag=screen?.querySelector('.screen-tag');if(tag)tag.textContent+=' · '+(['NVIDIA','Intel','AMD','Apple'].includes(state.backend)?'GPU 快速預覽':'快速預覽');
 function show(text){renderPreviewLoadingNotice(notice,state.desiredTime,text);}
 function hide(){notice.hidden=true;}
 const clamp=value=>Math.max(0,Math.min(state.duration,Number(value)||0));
 const indexFor=value=>Math.floor(Math.min(clamp(value),Math.max(0,state.duration-.001))/state.segmentSeconds);
 const contains=value=>value>=state.current.start&&((value<state.current.end-.0001)||(state.current.end>=state.duration&&value<=state.duration));
 function physicalSeek(){if(video.readyState<1)return;try{const target=Math.max(0,Math.min(state.current.end-state.current.start,state.desiredTime-state.current.start));if(Math.abs(descriptor.get.call(video)-target)>.01)descriptor.set.call(video,target);}catch{}}
 function virtualTime(){return loading?state.desiredTime:clamp(state.current.start+descriptor.get.call(video));}
 function prefetch(){
  if(disposed||state.current.end>=state.duration)return;
  const index=indexFor(state.current.end);if(state.ready.has(index))return;
  const promise=apexDesktop.prepareVideoSegment(state.id,state.current.end,true);state.ready.set(index,promise);
  promise.then(result=>{if(disposed)return;state.ready.set(index,result);while(state.ready.size>3)state.ready.delete(state.ready.keys().next().value);}).catch(()=>{if(state.ready.get(index)===promise)state.ready.delete(index);});
 }
 async function request(value){
  state.desiredTime=clamp(value);const index=indexFor(value);
  if(contains(state.desiredTime)&&pendingIndex===null){physicalSeek();return;}
  if(loading&&pendingIndex===index){show();return;}
  const version=++requestVersion;pendingIndex=index;loading=true;show();nativePause.call(video);
  try{
   await new Promise(resolve=>setTimeout(resolve,80));if(disposed||version!==requestVersion)return;
   // A foreground seek upgrades a queued native prefetch's priority.
   const result=await apexDesktop.prepareVideoSegment(state.id,state.desiredTime,false);
   if(disposed||version!==requestVersion)return;
   state.current={url:result.url,...result.segment};pendingIndex=null;video.src=result.url;video.load();
  }catch(error){
   if(disposed||version!==requestVersion)return;pendingIndex=null;loading=false;state.wantPlay=false;playing=false;$('#play').textContent='▶ 播放';nativePause.call(video);show('此位置載入失敗，請重新選取時間。');msg(error.message);
  }
 }
 function metadata(event){if(disposed||video.currentSrc!==state.current.url)return;physicalSeek();previousMetadata?.call(video,event);}
 function loaded(){
  if(disposed||!loading||video.currentSrc!==state.current.url||pendingIndex!==null||video.readyState<2)return;
  if(!contains(state.desiredTime)){request(state.desiredTime);return;}
  physicalSeek();loading=false;state.lastTime=virtualTime();hide();prefetch();
  if(state.wantPlay&&playing)nativePlay.call(video).catch(()=>{});
 }
 function ended(){if(disposed||!playing||!state.wantPlay||state.current.end>=state.duration)return;request(state.current.end);}
 function update(){if(!loading){state.lastTime=virtualTime();if(state.current.end-state.lastTime<2)prefetch();}}
 const previousMetadata=video.onloadedmetadata;
 video.onloadedmetadata=metadata;video.addEventListener('loadeddata',loaded);video.addEventListener('canplay',loaded);video.addEventListener('ended',ended);video.addEventListener('timeupdate',update);
 Object.defineProperty(video,'duration',{configurable:true,get:()=>state.duration});
 Object.defineProperty(video,'currentTime',{configurable:true,get:virtualTime,set:value=>{state.desiredTime=clamp(value);if(contains(state.desiredTime)&&pendingIndex===null){physicalSeek();}else request(state.desiredTime);}});
 video.play=function(){state.wantPlay=true;return loading?Promise.resolve():nativePlay.call(video);};
 video.pause=function(){state.wantPlay=false;return nativePause.call(video);};
 s.mediaDuration=state.duration;
 s.previewAdapter={get loading(){return loading;},get segment(){return {...state.current};},dispose(){state.lastTime=virtualTime();state.desiredTime=state.lastTime;disposed=true;requestVersion++;nativePause.call(video);video.removeEventListener('loadeddata',loaded);video.removeEventListener('canplay',loaded);video.removeEventListener('ended',ended);video.removeEventListener('timeupdate',update);video.onloadedmetadata=previousMetadata;for(const key of ['duration','currentTime','play','pause'])delete video[key];notice.remove();}};
 if(video.src!==state.current.url){video.src=state.current.url;video.load();}
 if(video.readyState>=1)metadata(new Event('loadedmetadata'));if(video.readyState>=2)loaded();
}
const screensBeforeSegmentedPreview=screens;screens=function(){sessions.forEach(s=>{s.previewAdapter?.dispose();s.previewAdapter=null;});screensBeforeSegmentedPreview();sessions.forEach(s=>installSegmentedPreview(s,s.video));};
const playbackBeforeSegmentedPreview=advancePlayback;advancePlayback=function(seconds){if(sessions.some((s,i)=>(i===0||dual)&&s.url&&s.previewAdapter?.loading))return;playbackBeforeSegmentedPreview(seconds);};
