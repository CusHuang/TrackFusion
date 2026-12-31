'use strict';
const videoLapScopeCache=new WeakMap();
// Lap comparison (GPS mode) is data-only: CSV / RCZ laps on a data clock, never scoped or driven by a (hidden) movie.
function lapComparisonDataOnly(){const body=document.body;return !!body&&body.classList.contains('gps-sector-mode')&&!body.classList.contains('alignment-mode');}
function videoDataBounds(s){const duration=videoDuration(s),limited=!lapComparisonDataOnly()&&(!!s.url||s.videoScope===true)&&duration>0,start=limited?Math.max(0,-s.offset):0,end=limited?Math.max(start,Math.min(s.duration>0?s.duration:duration-s.offset,duration-s.offset)):s.duration||(typeof videoIMUReady==='function'&&videoIMUReady(s)?Math.max(0,duration-s.offset):0);return {start,end,limited};}
function availableVideoLaps(s){const bounds=videoDataBounds(s),analysis=s.lapAnalysis,cached=videoLapScopeCache.get(s);if(cached&&cached.analysis===analysis&&cached.start===bounds.start&&cached.end===bounds.end&&cached.limited===bounds.limited)return cached.laps;const laps=(analysis?.laps||[]).filter(lap=>!bounds.limited||lap.end>bounds.start&&lap.start<bounds.end).map(lap=>bounds.limited&&(lap.start<bounds.start-.001||lap.end>bounds.end+.001)?{...lap,complete:false}:lap);videoLapScopeCache.set(s,{...bounds,analysis,laps});return laps;}
function playbackLap(s){return availableVideoLaps(s).find(l=>l.id===s.playbackLapId)||null;}
function clampVideoDataRange(s,start,end){const bounds=videoDataBounds(s);start=Math.max(bounds.start,Math.min(Math.max(bounds.start,bounds.end-.001),start));end=Math.max(start,Math.min(bounds.end,Math.max(start+.001,end)));return {start,end};}
function clipVideoLap(s,lap){const bounds=videoDataBounds(s),start=bounds.limited?Math.max(lap.start,bounds.start):lap.start,end=bounds.limited?Math.min(lap.end,bounds.end):lap.end;return {...lap,start,end,duration:Math.max(0,end-start),startIndex:Math.max(lap.startIndex||0,lowerChartIndex(s.points,start)),endIndex:Math.min(lap.endIndex??s.points.length-1,lowerChartIndex(s.points,end))};}
function lapVideoCoverage(s,lap){
 const duration=videoDuration(s);if(!s.url||!(duration>0))return s.url?'unknown':'none';
 const start=lap.start+s.offset,end=lap.end+s.offset;
 if(end<=0||start>=duration)return 'none';
 return start>=-.001&&end<=duration+.001?'full':'partial';
}
function lapVideoLabel(s,lap){if(lapComparisonDataOnly())return '';const coverage=lapVideoCoverage(s,lap);return coverage==='none'?lapUI(' · 無對應影片（僅數據）',' · No matching video (data only)'):coverage==='partial'?lapUI(' · 影片僅涵蓋部分',' · Partially covered by video'):'';}
function preferredVideoLaps(s){const laps=availableVideoLaps(s),complete=laps.filter(lap=>lap.complete&&!lap.invalid),choices=complete.length?complete:laps,full=choices.filter(lap=>lapVideoCoverage(s,lap)==='full'),partial=choices.filter(lap=>lapVideoCoverage(s,lap)==='partial');return full.length?full:partial.length?partial:choices;}
function updateLapVideoAvailability(){
 if(new URLSearchParams(location.search).get('render')==='export')return;
 const bt=dual?compareTime():t;
 sessions.slice(0,dual?2:1).forEach((s,i)=>{
  const root=$('[data-screen="'+i+'"]');if(!root)return;
  const duration=videoDuration(s),held=window.csvAlignmentHold?.frames[i],target=held?.url===s.url?held.time:(i?bt:t)+s.offset,missing=!!s.url&&duration>0&&(target<-.001||target>duration+.05);
  root.classList.toggle('lap-video-unavailable',missing);
  let notice=root.querySelector('.lap-video-unavailable-notice');
  if(missing){if(!notice){notice=document.createElement('div');notice.className='lap-video-unavailable-notice';notice.setAttribute('role','status');notice.setAttribute('data-literal','');root.append(notice);}const en=document.documentElement.lang==='en',text=en?'No video at this data time.\nRequired video time '+signedTime(target)+' · Video length '+format(duration)+'\nSelect a covered lap or import the corresponding recording.':'此數據時間沒有對應影片。\n所需影片時間 '+signedTime(target)+' · 影片長度 '+format(duration)+'\n請改選影片涵蓋的單圈，或匯入對應時段的影片。';if(notice.textContent!==text)notice.textContent=text;s.video?.pause();}
  if(notice)notice.hidden=!missing;
 });
}
let lapAvailabilityLanguage=document.documentElement.lang;new MutationObserver(()=>{const language=document.documentElement.lang;if(language!==lapAvailabilityLanguage){lapAvailabilityLanguage=language;updateLapVideoAvailability();}}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
const syncBeforeLapVideoAvailability=syncVideos;syncVideos=function(...args){if(lapComparisonDataOnly()){sessions.forEach(s=>s.video?.pause());return;}const result=syncBeforeLapVideoAvailability(...args);updateLapVideoAvailability();return result;};
function comparisonLapRange(s){const selected=playbackLap(s);if(selected)return clipVideoLap(s,selected);const {start,end}=videoDataBounds(s);return {start,end,duration:Math.max(0,end-start),startIndex:0,endIndex:s.points.length-1};}
function circuitBestValue(s){if(!s.lapAnalysis?.circuit)return null;if(videoDataBounds(s).limited)return availableVideoLaps(s).filter(lap=>lap.complete).reduce((best,lap)=>best===null?lap.duration:Math.min(best,lap.duration),null);return s.circuitBest?.bestLapSeconds||null;}
let videoScopeRefreshTimer=null;
function scheduleVideoScopeRefresh(){clearTimeout(videoScopeRefreshTimer);videoScopeRefreshTimer=setTimeout(()=>{if(lapZeroGesture||document.querySelector('.csv-clip.moving')){scheduleVideoScopeRefresh();return;}sources();if(typeof renderComparison==='function')renderComparison();},40);}
const offsetBeforeVideoScope=setOffset;setOffset=function(i,value,...args){const before=sessions[i].offset,result=offsetBeforeVideoScope(i,value,...args);if(sessions[i].offset!==before)scheduleVideoScopeRefresh();return result;};
function lapUI(zh,en){return typeof uiLanguage!=='undefined'&&uiLanguage==='en'?en:zh;}
async function updateCircuitBest(i){
 const s=sessions[i],points=s.points,raw=s.lapAnalysis;if(!raw?.circuit)return;const best=availableVideoLaps(s).filter(lap=>lap.complete).reduce((best,lap)=>!best||lap.duration<best.duration?lap:best,null),analysis=raw?{...raw,best}:null;if(!analysis?.best)return;
 const candidate={trackKey:analysis.trackKey,trackName:analysis.trackName,bestLapSeconds:analysis.best.duration,lapNumber:analysis.best.number,name:s.csvName||'CSV'};
 s.circuitBest=chooseCircuitRecord(s.circuitBest,candidate);
 try{if(window.apexDesktop?.saveCircuitBest){const saved=await apexDesktop.saveCircuitBest(candidate);if(s.points!==points||s.lapAnalysis!==raw)return;s.circuitBest=saved;}}
 catch(error){msg(lapUI('最佳圈儲存失敗：','Could not save best lap: ')+error.message);}
 sources();widgetList();editor();renderHUD();
}
const indexBeforeCircuitLaps=indexData;
indexData=function(s){indexBeforeCircuitLaps(s);s.lapAnalysis=analyzeSessionLaps(s);if(!s.lapAnalysis.laps.some(l=>l.id===s.playbackLapId))s.playbackLapId=null;if(s.circuitBest?.trackKey!==s.lapAnalysis.trackKey)s.circuitBest=null;};
const csvBeforeCircuitLaps=loadCSV;
loadCSV=async function(i,file){if(!file)return;const before=sessions[i].points;await csvBeforeCircuitLaps(i,file);if(sessions[i].points!==before){sessions[i].playbackLapId=null;await updateCircuitBest(i);if(i===1)selectBestComparisonLap();sources();}};
// A video copied from A for same-video lap comparison belongs to A's recording, not to telemetry newly imported into B
// (another driver or session). Drop that copy so B is data-only (laps unrestricted by A's movie) and B's own video, when
// imported, aligns against B's data. B's independently imported video never carries sharedVideoCloneId.
function sharedVideoClone(i){const s=sessions[i];return i===1&&!!s.url&&!!s.sharedVideoCloneId&&s.sharedVideoCloneId===s.nativeId;}
function detachSharedVideoClone(i){
 if(!sharedVideoClone(i))return false;const s=sessions[i];
 s.previewAdapter?.dispose();s.video?.pause();
 // The object URL is A's own; never revoke it here.
 Object.assign(s,{url:null,name:null,nativeId:null,sharedVideoCloneId:null,videoIMU:null,videoMetadata:null,fallback:false,mediaDuration:0,mediaDurationUrl:null,segmentedPreview:null,previewAdapter:null,offset:0,alignmentMethod:null,playbackLapId:null});
 if(typeof selectedLapZero!=='undefined')selectedLapZero[i]=null;
 screens();updateRange();sources();renderTimelines();return true;
}
function selectBestComparisonLap(){const s=sessions[1],laps=preferredVideoLaps(s).filter(lap=>lap.complete&&!lap.invalid),best=laps.reduce((best,lap)=>!best||lap.duration<best.duration?lap:best,null);if(best)selectPlaybackLap(1,best.id);}
// Selected laps start playback this many seconds before the start line (lead-in), clamped to the video/data scope.
const LAP_LEAD_IN_SECONDS=15;
function lapLeadInStart(s,lap){return Math.min(lap.start,Math.max(videoDataBounds(s).start,lap.start-LAP_LEAD_IN_SECONDS));}
function comparisonLeadStart(s,range){return playbackLap(s)?lapLeadInStart(s,range):range.start;}
// Dual-view time sync point picked on the GPS map: B time = anchor.b + (A time − anchor.a), instead of lap 0:00 to lap 0:00.
// Valid only for the A/B laps it was picked on, in time sync, outside lap comparison and alignment mode.
let dualSyncAnchor=null;
function activeDualAnchor(){const anchor=dualSyncAnchor;if(!anchor||!dual||$('#sync').value!=='time'||lapComparisonDataOnly()||document.body.classList.contains('alignment-mode'))return null;return anchor.aLap===sessions[0].playbackLapId&&anchor.bLap===sessions[1].playbackLapId&&anchor.aPoints===sessions[0].points&&anchor.bPoints===sessions[1].points?anchor:null;}
function selectPlaybackLap(i,id){
 const s=sessions[i],lap=availableVideoLaps(s).find(l=>l.id===id);if(id&&!lap)return false;s.playbackLapId=lap?.id||null;dualSyncAnchor=null;
 playing=false;$('#play').textContent='▶ 播放';sessions.forEach(item=>item.video?.pause());clearCSVAlignmentHold();
 const zero=lap&&csvLapStarts(s).find(item=>Math.abs(item.time-lap.start)<.001);if(zero)selectedLapZero[i]=zero.id;
 if(i===0){const total=mainMediaDuration(),offset=mainVideoOffset(),lead=lap?lapLeadInStart(s,lap):0,start=lap?Math.max(0,lead+offset):0,end=lap?Math.min(total,lap.end+offset):total;restoreTrimState(end>start?{start,end,locked:false}:undefined);t=lap?lead:minimumTime();}
 updateRange();syncVideos(true);renderHUD();sources();renderTimelines();
}
async function compareSessionLaps(isCurrent=()=>true){
 const a=sessions[0];if(!availableVideoLaps(a).length||!a.points.length)return;
 const originalB=sessions[1],bInput={points:originalB.points,id:originalB.nativeId,url:originalB.url,reference:originalB.referenceLap};
 const points=a.points,originalId=a.nativeId;let id=originalId;
 if(id&&window.apexDesktop?.duplicateVideo)id=await apexDesktop.duplicateVideo(id);
 if(!isCurrent()||a.points!==points||a.nativeId!==originalId||sessions[1]!==originalB||originalB.points!==bInput.points||originalB.nativeId!==bInput.id||originalB.url!==bInput.url||originalB.referenceLap!==bInput.reference)return;
 playing=false;clearCSVAlignmentHold();sessions[1].previewAdapter?.dispose();if(sessions[1].url?.startsWith('blob:')&&sessions[1].url!==a.url)URL.revokeObjectURL(sessions[1].url);
 const copy={...a,videoIMU:a.videoIMU?{...a.videoIMU,id,calibration:imuCalibration(a.videoIMU.calibration)}:null,map:{...a.map},video:null,previewAdapter:null,nativeId:id,sharedVideoCloneId:id||null,segmentedPreview:a.segmentedPreview?JSON.parse(JSON.stringify(a.segmentedPreview)):null};
 if(copy.segmentedPreview){copy.segmentedPreview.id=id;copy.segmentedPreview.ready=new Map();}
 // Separate the segment cursor and approved asset token for independent A/B seeks.
 sessions[1]=copy;if(copy.nativeId&&typeof loadVideoIMU==='function')loadVideoIMU(1,copy.nativeId);newAutoAlignmentInput(1);copy.autoAlignment=a.autoAlignment?.status==='success'?{status:'success',result:{...a.autoAlignment.result}}:null;
 const choices=preferredVideoLaps(a),first=playbackLap(a)||choices[0],best=choices.reduce((best,lap)=>!best||lap.duration<best.duration?lap:best,null),second=best?.id!==first.id?best:choices.find(l=>l.id!==first.id)||first;
 a.playbackLapId=first.id;copy.playbackLapId=second.id;
 const copiedWidgets=[];
 if(!widgets.some(w=>w.source===1))for(const widget of widgets.filter(w=>w.source===0)){const copy={...JSON.parse(JSON.stringify(widget)),id:nextId++,source:1};widgets.push(copy);copiedWidgets.push([widget,copy]);}
 $('#sync').value='time';setMode(true);selectPlaybackLap(0,first.id);widgetList();editor();
 if(typeof cloneScreenVideoBinding==='function'){
  const originals=widgets.filter(w=>w.source===0&&w.metric==='screen'),targets=widgets.filter(w=>w.source===1&&w.metric==='screen');
  await Promise.all(targets.map((target,index)=>{const original=copiedWidgets.find(([,copy])=>copy===target)?.[0]||originals[index];return original?cloneScreenVideoBinding(original,target):null;}));
 }
}
function renderCircuitCards(){
 $$('.source').forEach((card,i)=>{
  const s=sessions[i],scope=videoDataBounds(s),csvControl=card.querySelector('[data-csv]'),countNode=(csvControl?.closest('label')||csvControl)?.nextElementSibling;if(scope.limited&&s.points.length&&countNode?.tagName==='SMALL'){const count=Math.max(0,lowerChartIndex(s.points,scope.end+.000001)-lowerChartIndex(s.points,scope.start));countNode.textContent=count.toLocaleString()+' 筆數據 · '+(scope.end-scope.start).toFixed(1)+' 秒 · '+lapUI('影片範圍','Video range');}const analysis=s.lapAnalysis?{...s.lapAnalysis,laps:availableVideoLaps(s)}:null;if(!analysis?.laps.length)return;
  const section=document.createElement('section');section.className='circuit-laps';
  const title=analysis.circuit?lapUI('已辨識多圈賽道','Circuit laps detected'):lapUI('CSV / RCZ 單圈','CSV / RCZ laps');
  section.innerHTML=`<b>${title}</b>${analysis.circuit?`<small data-literal>${esc(analysis.trackName)}</small>`:''}<label>${lapUI('播放單圈','Playback lap')}<select data-playback-lap="${i}" aria-label="${i?'B':'A'} playback lap">${options([['',lapUI('整段資料','Full session')],...analysis.laps.map(l=>[l.id,'Lap '+l.number+' · '+format(l.duration)+' · '+(l.complete?lapUI('完整圈','Complete'):l.invalid?lapUI('無效圈','Invalid'):lapUI('未完成／不連續','Partial / discontinuous'))+lapVideoLabel(s,l)])],s.playbackLapId||'')}</select></label>${s.circuitBest?`<div class="circuit-best"><span>${lapUI('場地最佳圈','Track best')}</span><strong data-literal>${format(s.circuitBest.bestLapSeconds)}</strong></div>`:''}<small>${lapUI('僅完整有效圈更新最佳紀錄；CSV 圈速依取樣邊界估算。','Only complete valid laps update the best. CSV lap times use sampled boundaries.')}</small>${i===0&&s.url?`<button type="button" data-compare-session>${lapUI('同影片雙圈比較','Compare laps from this video')}</button>`:''}`;
  const selectedLap=playbackLap(s);if(selectedLap&&!lapComparisonDataOnly()&&lapVideoCoverage(s,selectedLap)!=='full'&&s.url){const note=document.createElement('small');note.className='lap-video-coverage-note';note.textContent=lapVideoCoverage(s,selectedLap)==='none'?lapUI('此單圈沒有對應影片，僅能比較數據。可切換 B 素材並匯入對應時段的影片。','This lap has no matching video. Data comparison is available; import the corresponding recording as separate B media.'):lapUI('影片僅涵蓋此圈的一部分；超出部分僅顯示數據。','Only part of this lap is in the video; uncovered times show data only.');section.append(note);}
  card.append(section);section.querySelector('select').onchange=e=>selectPlaybackLap(i,e.target.value);
  section.querySelector('[data-compare-session]')?.addEventListener('click',()=>compareSessionLaps().catch(error=>msg(error.message)));
 });
}
let lapDataOnlyState=false;
function refreshLapDataOnlyScope(){const now=lapComparisonDataOnly();if(now===lapDataOnlyState)return;lapDataOnlyState=now;if(now)sessions.forEach(s=>s.video?.pause());updateRange();}
const sourcesBeforeCircuitLaps=sources;sources=function(){refreshLapDataOnlyScope();for(const s of sessions)if(s.playbackLapId&&!playbackLap(s))s.playbackLapId=null;sourcesBeforeCircuitLaps();renderCircuitCards();if(lapComparisonDataOnly())$$('.source .drop-hint').forEach(hint=>{hint.textContent='拖入 CSV / RCZ 自動載入';});};
// Mode buttons toggle the body class after their own source rebuild; re-scope laps whenever data-only mode flips.
if(document.body)new MutationObserver(()=>{if(lapComparisonDataOnly()===lapDataOnlyState)return;sources();if(!lapDataOnlyState)syncVideos(true);}).observe(document.body,{attributes:true,attributeFilter:['class']});
// Data clock for lap comparison; the movie decoder is not the playback master there.
const advanceBeforeLapDataOnly=advancePlayback;advancePlayback=function(seconds){if(!lapComparisonDataOnly())return advanceBeforeLapDataOnly(seconds);const min=minimumTime(),max=endTime();t=Math.max(min,Math.min(max,t+seconds));if(t>=max){playing=false;$('#play').textContent='▶ 播放';}};
const rangeBeforeCircuitLaps=playbackVideoRange;
playbackVideoRange=function(){const range=rangeBeforeCircuitLaps();if((!playbackLap(sessions[0])&&!(dual&&playbackLap(sessions[1])))||document.body.classList.contains('alignment-mode'))return range;const a=comparisonLapRange(sessions[0]);let end=a.end;if(dual&&$('#sync').value==='time'&&(sessions[1].url||sessions[1].points.length)){const b=comparisonLapRange(sessions[1]),anchor=activeDualAnchor();end=Math.min(end,anchor?anchor.a+(b.end-anchor.b):a.start+b.duration);}const dataOnly=lapComparisonDataOnly(),lead=comparisonLeadStart(sessions[0],a)+mainVideoOffset(),start=dataOnly?lead:Math.max(range.start,lead),stop=dataOnly?end+mainVideoOffset():Math.min(range.end,end+mainVideoOffset());return stop>start?{start,end:stop}:{start:range.start,end:range.start};};
const compareBeforeCircuitLaps=compareTime;
compareTime=function(){
 if(!dual||(!playbackLap(sessions[0])&&!playbackLap(sessions[1]))||document.body.classList.contains('alignment-mode'))return compareBeforeCircuitLaps();const a=comparisonLapRange(sessions[0]),b=comparisonLapRange(sessions[1]);
 if($('#sync').value!=='gps'){const anchor=activeDualAnchor(),at=Math.max(comparisonLeadStart(sessions[1],b),anchor?anchor.b+(t-anchor.a):b.start+(t-a.start));$('#syncstatus').textContent=anchor?lapUI('依地圖同步點同時起跑','Synced from the map point'):lapUI('各圈 0:00 同步；播放至較短單圈終點','Lap-zero sync; stops at the shorter lap');return Math.min(b.end,at);}
 if(t<a.start){$('#syncstatus').textContent=lapUI('起點前預跑，依時間同步','Lead-in before the start line; time sync');return Math.max(comparisonLeadStart(sessions[1],b),b.start+(t-a.start));}
 const p=sample(sessions[0],t),lat=num(sessions[0],p,'lat'),lon=num(sessions[0],p,'lon');let at=null,best=Infinity;
 if(lat!==null&&lon!==null)for(let n=b.startIndex;n<=b.endIndex;n++){const point=sessions[1].points[n];if(point.t>=b.end)break;const la=num(sessions[1],point,'lat'),lo=num(sessions[1],point,'lon');if(la===null||lo===null)continue;const d=((lo-lon)*Math.cos(lat*Math.PI/180))**2+(la-lat)**2;if(d<best){best=d;at=point.t;}}
 $('#syncstatus').textContent=at===null?lapUI('GPS 資料不足，使用單圈時間同步','GPS unavailable; using lap time'):lapUI('GPS 僅比對所選 B 單圈','GPS matches only the selected B lap');return at??Math.min(b.end,b.start+Math.max(0,t-a.start));
};
const laneBeforeCircuitLaps=seekFromLane;
seekFromLane=function(i,videoTime){if(i!==1||!dual||(!playbackLap(sessions[0])&&!playbackLap(sessions[1])))return laneBeforeCircuitLaps(i,videoTime);const a=comparisonLapRange(sessions[0]),b=comparisonLapRange(sessions[1]),bt=Math.max(b.start,Math.min(b.end,videoTime-sessions[1].offset)),anchor=activeDualAnchor();let at=anchor?anchor.a+bt-anchor.b:a.start+bt-b.start;if($('#sync').value==='gps'){const p=sample(sessions[1],bt),lat=num(sessions[1],p,'lat'),lon=num(sessions[1],p,'lon');let best=Infinity;if(lat!==null&&lon!==null)for(let n=a.startIndex;n<a.endIndex;n++){const point=sessions[0].points[n],la=num(sessions[0],point,'lat'),lo=num(sessions[0],point,'lon');if(la===null||lo===null)continue;const d=(la-lat)**2+((lo-lon)*Math.cos(lat*Math.PI/180))**2;if(d<best){best=d;at=point.t;}}}return laneBeforeCircuitLaps(0,at+sessions[0].offset);};
const bestBeforeCircuitLaps=referenceBestTime;
referenceBestTime=function(s){return circuitBestValue(s)??bestBeforeCircuitLaps(s);};
const lapTimeBeforeCircuitLaps=referenceLapTime;
referenceLapTime=function(s,at){const selected=playbackLap(s),lap=selected&&at>=selected.start&&at<=selected.end?selected:s.lapAnalysis?.laps.find(l=>at>=l.start&&at<l.end);return lap?at-lap.start:lapTimeBeforeCircuitLaps(s,at);};
const sampleBeforeCircuitLaps=sample;
sample=function(s,at){const lap=playbackLap(s);return sampleBeforeCircuitLaps(s,lap&&Math.abs(at-lap.end)<.000001?lap.end-.000001:at);};
channelGroups.circuit=lapUI('賽道最佳圈','Circuit best lap');
const channelsBeforeCircuitLaps=channelRegistry;
channelRegistry=function(s){const all=channelsBeforeCircuitLaps(s);return circuitBestValue(s)?[...all,{index:-2,header:'Best lap * CIRCUIT',occurrence:0,group:'circuit',metric:'bestlap',unit:'',label:metrics.bestlap[0],count:1,virtual:'circuit-best'}]:all;};
const preferredBeforeCircuitLaps=preferredChannel;
preferredChannel=function(w,s){return w.metric==='bestlap'&&circuitBestValue(s)?channelRegistry(s).find(c=>c.virtual==='circuit-best'):preferredBeforeCircuitLaps(w,s);};
const valueBeforeCircuitLaps=widgetValue;
widgetValue=function(w,s,p){return w.metric==='bestlap'&&selectedChannel(w,s)?.virtual==='circuit-best'?circuitBestValue(s):valueBeforeCircuitLaps(w,s,p);};
const snapshotBeforeCircuitLaps=collectExportSnapshot;
collectExportSnapshot=function(){const snapshot=snapshotBeforeCircuitLaps();snapshot.session.csvMetadata=sessions[0].csvMetadata;snapshot.session.circuitBest=sessions[0].circuitBest;snapshot.session.playbackLapId=sessions[0].playbackLapId;return snapshot;};
sources();
