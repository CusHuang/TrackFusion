'use strict';
// Append timestamped fMP4 windows to one decoder. Original video/CSV clocks stay intact.
function installContinuousPreview(s,video){
 const state=s.segmentedPreview;
 if(!state?.fragmented||!video||!window.apexDesktop?.readPreviewSegment||typeof MediaSource==='undefined'||!MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E,mp4a.40.2"'))return false;
 const timeDescriptor=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime'),nativePlay=HTMLMediaElement.prototype.play,nativePause=HTMLMediaElement.prototype.pause;
 const source=new MediaSource(),url=URL.createObjectURL(source),records=new Map(),incoming=new Map();
 let buffer=null,mime=null,disposed=false,loading=true,pendingIndex=null,requestVersion=0,appendChain=Promise.resolve(),timer=null,prefetchTimer=null,resolveOpen,rejectOpen;
 const opened=new Promise((resolve,reject)=>{resolveOpen=resolve;rejectOpen=reject;});opened.catch(()=>{});
 const notice=document.createElement('div');notice.className='preview-seek-status';notice.setAttribute('role','status');notice.textContent='正在載入此位置…';video.closest('.screen')?.append(notice);
 const tag=video.closest('.screen')?.querySelector('.screen-tag');if(tag)tag.textContent+=' · '+(['NVIDIA','Intel','AMD','Apple'].includes(state.backend)?'GPU 快速預覽':'快速預覽')+' · 連續預覽';
 const clamp=value=>Math.max(0,Math.min(state.duration,Number(value)||0)),indexFor=value=>Math.floor(Math.min(clamp(value),Math.max(0,state.duration-.001))/state.segmentSeconds);
 const rawTime=()=>clamp(timeDescriptor.get.call(video)),virtualTime=()=>loading?state.desiredTime:rawTime();
 const metadataAt=value=>records.get(indexFor(value))||{...state.current,start:indexFor(value)*state.segmentSeconds,end:Math.min(state.duration,(indexFor(value)+1)*state.segmentSeconds)};
 function buffered(value){for(let n=0;n<video.buffered.length;n++)if(value>=video.buffered.start(n)-.001&&value<video.buffered.end(n)-.001)return true;return value>=state.duration-.05&&video.buffered.length>0&&video.buffered.end(video.buffered.length-1)>=state.duration-.05;}
 function show(text){renderPreviewLoadingNotice(notice,state.desiredTime,text);}
 function physicalSeek(){if(video.readyState<1)return;let target=clamp(state.desiredTime);if(target>=state.duration-.05&&video.buffered.length){const last=video.buffered.end(video.buffered.length-1);if(last>=state.duration-.05&&target>=last)target=Math.max(0,last-.000002);}if(Math.abs(rawTime()-target)>.012)try{timeDescriptor.set.call(video,target);}catch{}}
 function ready(){if(disposed||pendingIndex!==null||!buffered(state.desiredTime)||video.readyState<2)return;loading=false;state.lastTime=rawTime();state.current=metadataAt(state.lastTime);notice.hidden=true;if(playing&&state.wantPlay)nativePlay.call(video).catch(()=>{});}
 function operation(action){return new Promise((resolve,reject)=>{if(disposed||!buffer||source.readyState==='closed'){reject(Error('Preview disposed'));return;}const done=()=>{clean();resolve();},failed=()=>{clean();reject(Error('Media buffer update failed'));},clean=()=>{buffer.removeEventListener('updateend',done);buffer.removeEventListener('error',failed);buffer.removeEventListener('abort',failed);};buffer.addEventListener('updateend',done,{once:true});buffer.addEventListener('error',failed,{once:true});buffer.addEventListener('abort',failed,{once:true});try{action();}catch(error){clean();reject(error);}});}
 async function evict(){const center=indexFor(state.desiredTime),start=Math.max(0,(center-1)*state.segmentSeconds),end=Math.min(state.duration,(center+3)*state.segmentSeconds);if(start>0&&buffer.buffered.length&&buffer.buffered.start(0)<start-.01)await operation(()=>buffer.remove(0,start));if(buffer.buffered.length&&buffer.buffered.end(buffer.buffered.length-1)>end+.01)await operation(()=>buffer.remove(end,state.duration+.1));for(const[index]of records)if(index<center-1||index>center+2)records.delete(index);}
 async function append(result){
  await opened;if(disposed)return;
  const index=indexFor(result.segment.start);if(records.has(index)&&buffered(result.segment.start+.04))return;
  if(!buffer){if(!MediaSource.isTypeSupported(result.mime))throw Error('Unsupported media buffer codec');buffer=source.addSourceBuffer(result.mime);mime=result.mime;source.duration=state.duration;}
  if(mime!==result.mime){if(!buffer.changeType)throw Error('Preview codec changed');buffer.changeType(result.mime);mime=result.mime;}
  buffer.timestampOffset=result.segment.start;buffer.appendWindowEnd=Infinity;buffer.appendWindowStart=result.segment.start;buffer.appendWindowEnd=result.segment.end+(result.segment.end>=state.duration ? .06 : 0);
  await operation(()=>buffer.appendBuffer(result.bytes));
  if(disposed)return;records.set(index,{url:result.url,...result.segment});source.duration=state.duration;await evict();if(result.segment.end>=state.duration&&source.readyState==='open')source.endOfStream();
 }
 function ensure(value,foreground){
  const index=indexFor(value);if(records.has(index)&&buffered(value))return Promise.resolve(records.get(index));
  if(incoming.has(index)){if(foreground)apexDesktop.prepareVideoSegment(state.id,value,false).catch(()=>{});return incoming.get(index);}
  const task=(async()=>{const result=await apexDesktop.readPreviewSegment(state.id,value,!foreground);if(disposed)return null;const update=appendChain.catch(()=>{}).then(()=>append(result));appendChain=update.catch(()=>{});await update;return result;})();incoming.set(index,task);task.finally(()=>{if(incoming.get(index)===task)incoming.delete(index);}).catch(()=>{});return task;
 }
 function ahead(){if(disposed||loading)return;const base=indexFor(virtualTime());for(let step=1;step<=2;step++){const target=(base+step)*state.segmentSeconds;if(target>=state.duration)break;if(!records.has(base+step)&&!incoming.has(base+step))ensure(target,false).catch(()=>{});}}
 function fail(error){if(disposed)return;state.continuousFailure=String(error?.message||error?.code||'Media buffer unavailable');const position=virtualTime(),wanted=state.wantPlay;adapter.dispose();state.fragmented=false;state.desiredTime=position;state.lastTime=position;state.wantPlay=wanted;if(tag)tag.textContent=tag.textContent.split(' · ')[0];installLegacySegmentedPreview(s,video);}
 function request(value,immediate=false){
  state.desiredTime=clamp(value);const index=indexFor(value);
  const lookahead=Math.min(Math.max(0,state.duration-.001),state.desiredTime+.2),needsNext=indexFor(lookahead)!==index&&!buffered(lookahead);
  if(buffered(state.desiredTime)&&!needsNext){requestVersion++;pendingIndex=null;clearTimeout(timer);loading=false;state.current=metadataAt(state.desiredTime);physicalSeek();notice.hidden=true;ahead();return;}
  if(pendingIndex===index){show();return;}
  pendingIndex=index;loading=true;show();nativePause.call(video);const version=++requestVersion;clearTimeout(timer);
  timer=setTimeout(async()=>{try{await ensure(state.desiredTime,true);if(disposed||version!==requestVersion)return;
   // Decoders can need a frame from the next window to complete an edge seek.
   const next=Math.min(Math.max(0,state.duration-.001),state.desiredTime+.2);
   if(indexFor(next)!==indexFor(state.desiredTime)){await ensure(next,true);if(disposed||version!==requestVersion)return;}
   pendingIndex=null;state.current=metadataAt(state.desiredTime);physicalSeek();ready();ahead();}catch(error){if(disposed||version!==requestVersion)return;fail(error);}},immediate?0:60);
 }
 function update(){if(disposed||loading)return;state.lastTime=rawTime();state.desiredTime=state.lastTime;state.current=metadataAt(state.lastTime);ahead();}
 function waiting(){if(disposed||!playing||rawTime()>=state.duration-.1||buffered(rawTime()))return;const position=rawTime(),boundary=Math.round(position/state.segmentSeconds)*state.segmentSeconds;state.desiredTime=Math.abs(boundary-position)<.08?Math.min(state.duration,boundary):position;request(state.desiredTime,true);}
 function mediaError(event){if(disposed)return;event.stopImmediatePropagation();fail(video.error);}
 function closed(){if(!disposed)fail(Error('Media buffer detached'));}
 source.addEventListener('sourceopen',()=>resolveOpen(),{once:true});source.addEventListener('sourceclose',closed);
 video.addEventListener('loadeddata',ready);video.addEventListener('canplay',ready);video.addEventListener('timeupdate',update);video.addEventListener('waiting',waiting);video.addEventListener('error',mediaError);
 Object.defineProperty(video,'duration',{configurable:true,get:()=>state.duration});Object.defineProperty(video,'currentTime',{configurable:true,get:virtualTime,set:value=>request(value)});
 video.play=function(){state.wantPlay=true;if(loading)return Promise.resolve();return nativePlay.call(video);};video.pause=function(){state.wantPlay=false;return nativePause.call(video);};
 const adapter={mode:'continuous',get loading(){return loading;},get segment(){return {...metadataAt(virtualTime())};},get buffered(){return Array.from({length:video.buffered.length},(_,n)=>({start:video.buffered.start(n),end:video.buffered.end(n)}));},dispose(){if(disposed)return;const position=virtualTime();disposed=true;requestVersion++;clearTimeout(timer);clearInterval(prefetchTimer);state.desiredTime=state.lastTime=position;nativePause.call(video);rejectOpen(Error('Preview disposed'));source.removeEventListener('sourceclose',closed);video.removeEventListener('loadeddata',ready);video.removeEventListener('canplay',ready);video.removeEventListener('timeupdate',update);video.removeEventListener('waiting',waiting);video.removeEventListener('error',mediaError);try{if(buffer?.updating)buffer.abort();}catch{}for(const key of ['duration','currentTime','play','pause'])delete video[key];URL.revokeObjectURL(url);notice.remove();}};
 s.previewAdapter=adapter;s.mediaDuration=state.duration;video.src=url;video.load();prefetchTimer=setInterval(ahead,500);request(state.desiredTime,true);return true;
}
const installLegacySegmentedPreview=installSegmentedPreview;
installSegmentedPreview=function(s,video){if(!installContinuousPreview(s,video))installLegacySegmentedPreview(s,video);};
// Use the decoder's clock during playback. A wall-clock loop must not repeatedly
// seek a running video to catch up after decoder start-up or frame scheduling.
const advanceBeforeContinuousPreview=advancePlayback;
advancePlayback=function(seconds){const s=sessions[0],video=s.video;if(!s.url||!video||(s.segmentedPreview&&s.previewAdapter?.mode!=='continuous'))return advanceBeforeContinuousPreview(seconds);if(sessions.some((item,i)=>(i===0||dual)&&item.previewAdapter?.loading))return;const minimum=minimumTime(),end=endTime(),position=video.currentTime-mainVideoOffset();t=Math.max(minimum,Math.min(end,position));if(t>=end-.001||((video.ended||video.readyState<=2)&&t>=end-.05)){t=end;playing=false;$('#play').textContent='▶ 播放';video.pause();video.currentTime=end+mainVideoOffset();}};
const syncBeforeContinuousPreview=syncVideos;
syncVideos=function(force=false){
 const visible=sessions.slice(0,dual?2:1);
 if(window.csvAlignmentHold)return syncBeforeContinuousPreview(force);
 const waiting=()=>playing&&visible.some(s=>s.previewAdapter?.mode==='continuous')&&visible.some(s=>s.previewAdapter?.loading);
 // Buffering freezes the playback clock, but must not swallow a newer user seek.
 // Apply forced targets to every decoder before deciding whether to wait again.
 if(force||!waiting()){
  const result=syncBeforeContinuousPreview(force);
  if(!waiting())return result;
 }
 for(const s of visible){if(s.video)HTMLMediaElement.prototype.pause.call(s.video);if(s.segmentedPreview)s.segmentedPreview.wantPlay=true;}
};
