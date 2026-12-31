'use strict';
const referenceBusy=[false,false],referenceRevision=[0,0];
async function clearVideoLinkedInputs(source){
 const s=sessions[source];++referenceRevision[source];
 Object.assign(s,{videoIMU:null,timelineRanges:[],alignmentMethod:null,rows:[],headers:[],units:[],map:{},points:[],duration:0,offset:0,csvName:'',csvMetadata:null,lapAnalysis:null,circuitBest:null,playbackLapId:null,referenceLap:null,speedUnit:'km/h',timeUnit:'s'});
 if(typeof selectedLapZero!=='undefined')selectedLapZero[source]=null;
 if(typeof clearCSVAlignmentHold==='function')clearCSVAlignmentHold();
 if(typeof newAutoAlignmentInput==='function')newAutoAlignmentInput(source);
 if(source===0){restoreTrimState(undefined);t=0;}
 for(const range of comparisonState.ranges)if(range.source===source)Object.assign(range,{start:0,end:15,userSet:false});
 chartDataCache=null;initializeComparison();renderComparison();updateRange();updateTrimUI();syncVideos(true);sources();widgetList();editor();renderHUD();renderTimelines();
 try{await window.apexDesktop?.clearReference(source);}catch(error){msg('清除最佳圈參考失敗：'+error.message);}
}
function installReferenceLap(source,value){
 if(![0,1].includes(source))throw Error('Invalid source');
 if(value&&(!Number.isFinite(value.bestLapSeconds)||value.bestLapSeconds<=0))throw Error('Invalid best lap');
 sessions[source].referenceLap=value?JSON.parse(JSON.stringify(value)):null;
 sources();widgetList();editor();renderHUD();
}
async function importReferenceLap(source,file){
 if(referenceBusy[source])return;
 const version=++referenceRevision[source];referenceBusy[source]=true;sources();
 try{
  if(!window.apexDesktop?.pickReference)throw Error('RCZ import requires the desktop app.');
  const result=file?await apexDesktop.importDroppedReference(file,source):await apexDesktop.pickReference(source);
  if(result&&version===referenceRevision[source]){installReferenceLap(source,result);msg((typeof uiLanguage!=='undefined'&&uiLanguage==='en'?'Best lap loaded: ':'已載入最佳圈：')+format(result.bestLapSeconds));}
 }catch(error){msg((typeof uiLanguage!=='undefined'&&uiLanguage==='en'?'RCZ import failed: ':'RCZ 匯入失敗：')+error.message);}
 finally{referenceBusy[source]=false;sources();}
}
async function clearReferenceLap(source){
 if(referenceBusy[source])return;
 ++referenceRevision[source];
 try{await window.apexDesktop?.clearReference(source);installReferenceLap(source,null);}catch(error){msg(error.message);}
}
const sourcesBeforeReference=sources;
sources=function(){sourcesBeforeReference();$$('.source').forEach((card,source)=>{
 const value=sessions[source].referenceLap,section=document.createElement('section');section.className='reference-import';
 section.innerHTML=`<b>最佳圈參考</b><button type="button" data-reference-import="${source}" ${referenceBusy[source]?'disabled':''}>＋ 匯入最佳圈 RCZ</button>${value?`<div class="reference-result"><strong data-reference-best="${source}" data-literal>${format(value.bestLapSeconds)}</strong><button type="button" data-reference-clear="${source}" ${referenceBusy[source]?'disabled':''}>移除參考</button></div><small data-literal>${esc(value.trackName||'RaceChrono')} · ${esc(value.name)}</small>`:'<small>選擇歷史最佳圈 RCZ，與主數據 CSV / RCZ 分開。</small>'}`;
 const csv=card.querySelector('[data-csv]')?.parentElement.nextElementSibling;
 if(csv)csv.after(section);else card.append(section);
 if(value?.telemetry?.channels?.length){const note=document.createElement('small');note.dataset.literal='';note.textContent=(typeof uiLanguage!=='undefined'&&uiLanguage==='en'?'RCZ recorded: ':'RCZ 實錄：')+[...new Set(value.telemetry.channels.map(c=>metrics[c.metric]?.[0]||c.metric))].join('、');section.append(note);}
 section.querySelector('[data-reference-import]').onclick=()=>importReferenceLap(source);
 section.querySelector('[data-reference-clear]')?.addEventListener('click',()=>clearReferenceLap(source));
 const hint=card.querySelector('.drop-hint');if(hint)hint.textContent='拖入 MOV / MP4 / CSV / RCZ 自動載入';
 });};
const snapshotBeforeReference=collectExportSnapshot;
collectExportSnapshot=function(){const snapshot=snapshotBeforeReference();snapshot.session.referenceLap=sessions[0].referenceLap?JSON.parse(JSON.stringify(sessions[0].referenceLap)):null;return snapshot;};
const referenceInitialVersions=[...referenceRevision];
window.apexDesktop?.getSettings().then(settings=>{
 settings.referenceLaps?.slice(0,2).forEach((value,i)=>{if(referenceRevision[i]===referenceInitialVersions[i]&&value&&Number.isFinite(value.bestLapSeconds)&&value.bestLapSeconds>0)sessions[i].referenceLap=value;});sources();widgetList();editor();renderHUD();
}).catch(()=>{});
sources();
