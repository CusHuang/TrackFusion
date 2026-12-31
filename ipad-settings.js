'use strict';
// Session settings for the iPad web app (v0.1.148): per-view time offsets that the user adjusted by hand, the selected
// laps and the view mode survive reopening (IndexedDB, Data/session-settings.json), and can be exported / imported as
// a JSON file in case Safari clears the site's storage. Settings belong to media by file name: they are applied only
// when a view holds the same video and CSV / RCZ names, so a different recording never inherits another's offset.
// Offsets found by automatic alignment are not forced back: the same media aligns again to the same result.
const TF_SETTINGS={
 MODES:['single','dual','laps'],
 empty(){return {video:null,telemetry:null,offset:0,offsetManual:false,lap:null};},
 cleanName(value){return typeof value==='string'&&value.trim()?value.trim().slice(0,255):null;},
 cleanView(view){
  const v=view&&typeof view==='object'?view:{},offset=Number(v.offset);
  return {video:TF_SETTINGS.cleanName(v.video),telemetry:TF_SETTINGS.cleanName(v.telemetry),
   offset:Number.isFinite(offset)?Math.max(-86400,Math.min(86400,offset)):0,offsetManual:v.offsetManual===true,
   lap:Number.isInteger(v.lap)&&v.lap>=0&&v.lap<100000?v.lap:null};
 },
 // Only TrackFusion's own localStorage preferences, bounded in count and size.
 cleanLocal(local){
  const out={};if(!local||typeof local!=='object')return out;let total=0;
  for(const [key,value]of Object.entries(local).slice(0,100)){
   if(!/^trackfusion\.[A-Za-z0-9._-]{1,80}$/.test(key)||typeof value!=='string'||value.length>200000)continue;
   if((total+=value.length)>1000000)break;out[key]=value;
  }
  return out;
 },
 // Throws on anything that is not a TrackFusion settings file; returns a normalised copy.
 parse(input){
  const data=typeof input==='string'?JSON.parse(input):input;
  if(!data||data.app!=='TrackFusion'||data.kind!=='settings'||data.version!==1||!Array.isArray(data.views))throw Error('not-settings');
  return {app:'TrackFusion',kind:'settings',version:1,savedAt:typeof data.savedAt==='string'?data.savedAt.slice(0,40):null,
   mode:TF_SETTINGS.MODES.includes(data.mode)?data.mode:'single',views:[0,1].map(i=>TF_SETTINGS.cleanView(data.views[i])),local:TF_SETTINGS.cleanLocal(data.local)};
 },
 make(mode,views,local,savedAt){return TF_SETTINGS.parse({app:'TrackFusion',kind:'settings',version:1,savedAt,mode,views,local});},
 hasMedia(view){return !!(view?.video||view?.telemetry);},
 // A saved view applies to the current one only when both hold exactly the same media names.
 matches(saved,current){return TF_SETTINGS.hasMedia(saved)&&saved.video===current?.video&&saved.telemetry===current?.telemetry;},
 // What to store: a view still waiting for its media keeps the saved values; a view with any media reports itself.
 merge(pending,current){
  return current.map((view,i)=>pending[i]&&!TF_SETTINGS.hasMedia(view)?pending[i]:view);
 },
 fileName(date=new Date()){const p=n=>String(n).padStart(2,'0');return `TrackFusion-設定-${date.getFullYear()}${p(date.getMonth()+1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}.json`;},
};
if(typeof module!=='undefined')module.exports=TF_SETTINGS;

if(typeof document!=='undefined')(function(){
 const ipad=window.trackFusionIPad;if(!ipad||ipad.isExportRender||typeof sessions==='undefined')return;
 const S=TF_SETTINGS,PATH='session-settings.json';
 const en=()=>typeof uiLanguage!=='undefined'&&uiLanguage==='en',say=(zh,english)=>en()?english:zh;
 // ---- current state -----------------------------------------------------------------------------------------------
 function currentMode(){return document.body.classList.contains('gps-sector-mode')?'laps':typeof dual!=='undefined'&&dual?'dual':'single';}
 function currentView(i){
  const s=sessions[i],status=s.autoAlignment?.status,offset=Number(s.offset)||0;
  // Manual: changed after a successful alignment, or set by hand where no alignment succeeded.
  const manual=status==='manual'||status!=='success'&&status!=='working'&&Math.abs(offset)>1e-6;
  let lap=null;try{lap=typeof playbackLap==='function'?playbackLap(s)?.number??null:null;}catch{}
  return S.cleanView({video:s.url?s.name:null,telemetry:s.points?.length?s.csvName:null,offset,offsetManual:manual,lap});
 }
 function currentLocal(){const out={};try{for(let n=0;n<localStorage.length;n++){const key=localStorage.key(n);if(key?.startsWith('trackfusion.'))out[key]=localStorage.getItem(key);}}catch{}return S.cleanLocal(out);}
 // ---- pending settings: applied view by view as soon as matching media is loaded ---------------------------------
 let pending=[null,null],pendingMode=null,ready=false,lastSaved='';
 function setPending(settings){pending=settings.views.map(v=>S.hasMedia(v)?v:null);pendingMode=settings.mode;}
 function lapId(i,number){return sessions[i].lapAnalysis?.laps?.find(l=>l.number===number&&l.complete&&!l.invalid)?.id||null;}
 function applyView(i){
  const target=pending[i];if(!target)return false;const current=currentView(i);
  if(!S.matches(target,current))return false;
  if(target.lap!==null&&current.lap!==target.lap&&typeof selectPlaybackLap==='function'){const id=lapId(i,target.lap);if(id)selectPlaybackLap(i,id);}
  // setOffset marks the value as a manual edit, so a running automatic alignment keeps it instead of replacing it.
  if(target.offsetManual&&Math.abs((Number(sessions[i].offset)||0)-target.offset)>1e-6&&typeof setOffset==='function')setOffset(i,target.offset);
  pending[i]=null;return true;
 }
 function applyMode(){
  if(!pendingMode)return;
  // Lap comparison needs A's lap first; wait until A no longer waits for its media.
  if(pending[0])return;
  const mode=pendingMode;pendingMode=null;if(currentMode()===mode)return;
  if(mode==='laps')document.querySelector('#gps-sectors-mode')?.click();
  else if(mode==='dual'&&typeof setMode==='function')setMode(true);
 }
 function tick(){
  if(!ready)return;
  try{applyView(0);applyMode();applyView(1);}catch(error){console.warn('TrackFusion settings',error);}
  const settings=snapshot(),text=JSON.stringify({...settings,savedAt:null});
  if(text!==lastSaved){lastSaved=text;ipad.native('writeText',{path:PATH,text:JSON.stringify(settings,null,1)}).catch(()=>{lastSaved='';});}
 }
 function snapshot(){return S.make(pendingMode||currentMode(),S.merge(pending,[0,1].map(currentView)),currentLocal(),new Date().toISOString());}
 // ---- launch: restore after the last media were reopened ---------------------------------------------------------
 (async()=>{
  try{await window.trackFusionSessionMemory?.ready;}catch{}
  try{const text=await ipad.native('readText',{path:PATH});if(text){const saved=S.parse(text);setPending(saved);lastSaved=JSON.stringify({...saved,savedAt:null});}}catch(error){console.warn('TrackFusion settings',error);}
  ready=true;tick();setInterval(tick,1000);
  window.addEventListener('pagehide',tick);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')tick();});
 })();
 // ---- export / import (buttons in the media dialog) --------------------------------------------------------------
 async function exportSettings(){
  const settings=snapshot(),name=S.fileName(),file=new File([JSON.stringify(settings,null,2)],name,{type:'application/json'});
  // iPad: the share sheet offers "Save to Files"; elsewhere a normal download.
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:name});return true;}catch(error){if(error?.name==='AbortError')return false;}}
  const url=URL.createObjectURL(file),link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);return true;
 }
 async function importSettings(){
  const picked=await ipad.native('pickText',{kind:'json'});if(!picked)return null;
  let settings;try{settings=S.parse(picked.text);}catch{throw Error(say('這不是 TrackFusion 設定檔。','This is not a TrackFusion settings file.'));}
  try{for(const [key,value]of Object.entries(settings.local))localStorage.setItem(key,value);}catch{}
  setPending(settings);lastSaved='';tick();
  const waiting=pending.map((v,i)=>v?(i?'B':'A')+'：'+[v.video,v.telemetry].filter(Boolean).join(' + '):null).filter(Boolean);
  return {settings,waiting};
 }
 window.trackFusionSettings={snapshot,exportSettings,importSettings,tick,pending:()=>pending.slice()};
 // The media dialog is rebuilt on every open (ipad.js); add the two buttons after it renders.
 const dialog=document.getElementById('ipad-media-dialog');if(!dialog)return;
 function addButtons(){
  const bar=dialog.querySelector('.ipad-media-buttons');if(!bar||bar.querySelector('.ipad-settings-export'))return;
  const out=document.createElement('button'),into=document.createElement('button');out.type=into.type='button';out.className='ipad-settings-export';into.className='ipad-settings-import';
  out.textContent=say('匯出設定','Export settings');into.textContent=say('匯入設定','Import settings');
  out.title=say('時間偏移、選的圈、比較模式與顯示偏好存成一個檔案','Save offsets, selected laps, comparison mode and display preferences to a file');
  out.onclick=async()=>{try{if(await exportSettings())msg(say('已匯出設定。','Settings exported.'));}catch(error){alert(error.message);}};
  into.onclick=async()=>{try{const result=await importSettings();if(!result)return;dialog.close();
   msg(result.waiting.length?say('已匯入設定。匯入相同檔名的素材後會自動套用：','Settings imported. They apply when the same files are loaded: ')+result.waiting.join('；'):say('已匯入並套用設定。','Settings imported and applied.'));}
   catch(error){alert(error.message);}};
  bar.prepend(out,into);
 }
 new MutationObserver(addButtons).observe(dialog,{childList:true,subtree:true});
})();
