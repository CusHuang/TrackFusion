'use strict';
// iPad replacement for Electron's preload bridge. Loaded before every app script so the renderer takes its desktop
// code paths. The native side (picking, storage, video metadata) is either Swift (Playground build: WKWebView "tf"
// message handler) or web-native.js (Safari web app: window.trackFusionNativeImpl); the desktop RCZ parsers run in a
// web worker (ipad-core.js).
(function(){
 const handler=window.webkit?.messageHandlers?.tf;
 const web=window.trackFusionNativeImpl?.web?window.trackFusionNativeImpl:null;
 const isExportRender=new URLSearchParams(location.search).get('render')==='export';
 const listeners={exportProgress:new Set(),progress:new Set(),copy:new Set()};
 // ---- on-screen error report (no Web Inspector at the track): tap to copy, × to close ------------------------------
 const errors=[];let errorBox=null;
 function showErrors(){
  if(!document.body){document.addEventListener('DOMContentLoaded',showErrors,{once:true});return;}
  if(!errorBox){errorBox=document.createElement('div');errorBox.id='ipad-error-report';errorBox.setAttribute('role','alert');errorBox.innerHTML='<b>TrackFusion iPad 錯誤（點文字可複製）</b><button type="button" aria-label="close">×</button><pre></pre>';errorBox.querySelector('button').onclick=()=>{errorBox.remove();errorBox=null;errors.length=0;};errorBox.querySelector('pre').onclick=()=>navigator.clipboard?.writeText(errors.join('\n\n')).catch(()=>{});errorBox.style.cssText='position:fixed;left:8px;bottom:8px;z-index:2147483647;max-width:min(720px,90vw);max-height:40vh;overflow:auto;background:#2a0b0f;color:#ffd7dc;border:1px solid #ff5a6e;border-radius:8px;padding:8px 10px;font:12px/1.4 ui-monospace,Menlo,monospace;box-shadow:0 6px 24px #0008';errorBox.querySelector('button').style.cssText='position:absolute;right:6px;top:4px;background:none;border:0;color:inherit;font-size:18px';errorBox.querySelector('pre').style.cssText='white-space:pre-wrap;margin:6px 0 0';}
  errorBox.querySelector('pre').textContent=errors.slice(-6).join('\n\n');if(!errorBox.isConnected)document.body.append(errorBox);
 }
 function report(text){text=String(text).slice(0,1600);if(errors.at(-1)===text)return;errors.push(text);if(errors.length>20)errors.shift();showErrors();}
 window.addEventListener('error',event=>{if(event.target&&event.target!==window&&!event.message)return;report((event.message||'Error')+(event.filename?'\n@ '+event.filename.split('/').pop()+':'+event.lineno+':'+event.colno:'')+(event.error?.stack?'\n'+event.error.stack:''));});
 window.addEventListener('unhandledrejection',event=>{const r=event.reason;report('Unhandled: '+(r?.message||r)+(r?.stack?'\n'+r.stack:''));});
 window.trackFusionReportError=report;
 // ---- native transport -------------------------------------------------------------------------------------------
 // The web build and Electron tests install a local implementation with the same command contract
 // (trackFusionNativeImpl / trackFusionNativeMock). Swift answers every {id,cmd,args} message by calling
 // trackFusionNative.reply({id,ok,value}) (plain WKScriptMessageHandler + evaluateJavaScript: compiles the same on
 // every iPadOS SDK).
 const pendingNative=new Map();let nativeSeq=0;
 function native(cmd,args={}){
  const local=web||window.trackFusionNativeMock;
  if(local)return Promise.resolve().then(()=>local(cmd,args));
  if(!handler)return Promise.reject(Error('iPad native bridge unavailable'));
  return new Promise((resolve,reject)=>{const id=++nativeSeq;pendingNative.set(id,{resolve,reject});try{handler.postMessage({id,cmd,args});}catch(error){pendingNative.delete(id);reject(error);}});
 }
 window.trackFusionNative={
  call:native,
  reply(message){const job=pendingNative.get(message?.id);if(!job)return;pendingNative.delete(message.id);message.ok?job.resolve(message.value??null):job.reject(Error(String(message.value||'iPad native error')));},
  emit(name,data){for(const fn of listeners[name]||[])try{fn(data);}catch(error){console.error(error);}}
 };
 // ---- preferences (Documents/TrackFusionData/preferences.json) ----------------------------------------------------
 const DATA_PREFS='preferences.json';
 let prefs={language:'zh-TW',circuitBests:[],lastSession:{layout:null,inputs:[{video:null,telemetry:null},{video:null,telemetry:null}]}};
 const referenceLaps=[null,null],referenceVersions=[0,0];
 let prefsLoaded=null,prefsWrite=Promise.resolve();
 function cleanSession(value){
  const id=v=>typeof v==='string'&&/^[A-Za-z0-9-]{8,64}$/.test(v)?v:null;
  const layout=value?.layout&&value.layout.version===1&&Array.isArray(value.layout.choices)?{version:1,choices:[0,1].map(i=>typeof value.layout.choices[i]==='string'&&value.layout.choices[i].length<=300?value.layout.choices[i]:''),target:value.layout.target===1?1:0,dual:value.layout.dual===true}:null;
  return {layout,inputs:[0,1].map(i=>({video:id(value?.inputs?.[i]?.video),telemetry:id(value?.inputs?.[i]?.telemetry)}))};
 }
 function loadPrefs(){
  return prefsLoaded||=native('readText',{path:DATA_PREFS}).then(text=>{
   if(!text)return;const saved=JSON.parse(text);
   if(['zh-TW','en'].includes(saved.language))prefs.language=saved.language;
   if(Array.isArray(saved.circuitBests)&&typeof cleanCircuitRecord==='function')prefs.circuitBests=saved.circuitBests.slice(0,500).map(cleanCircuitRecord).filter(Boolean);
   else if(Array.isArray(saved.circuitBests))prefs.circuitBests=saved.circuitBests.slice(0,500);
   prefs.lastSession=cleanSession(saved.lastSession);
  }).catch(error=>console.warn('preferences',error));
 }
 function savePrefs(){const text=JSON.stringify(prefs,null,2);prefsWrite=prefsWrite.catch(()=>{}).then(()=>native('writeText',{path:DATA_PREFS,text}));return prefsWrite;}
 function visiblePrefs(){return {language:prefs.language,circuitBests:prefs.circuitBests,referenceLaps:[...referenceLaps]};}
 // ---- media registry ---------------------------------------------------------------------------------------------
 // Imported files are copied (APFS clone when possible) to Documents/TrackFusionMedia/<id>/<name>; ids are stable
 // across launches, so the last session can be reopened. duplicateVideo() aliases keep the desktop's
 // "independent approved id per view" contract.
 const assets=new Map();let aliasSeq=0;
 function baseId(id){return assets.get(id)?.mediaId||id;}
 function rational(info){
  const v=info.frameDuration;if(v&&v.value>0&&v.timescale>0){const g=(a,b)=>b?g(b,a%b):a,d=g(v.timescale,v.value);return (v.timescale/d)+'/'+(v.value/d);}
  return String(Math.round((info.fps||30)*1000)/1000);
 }
 function videoMetadata(info){
  if(!info)return null;
  const codec=info.codec==='hevc'?'hevc':info.codec==='h264'?'h264':String(info.codec||'');
  const bits=info.bits>8?info.bits:8,hdr=!!info.hdr,profile=bits>8?2:1,compat=bits>8?4:6;
  const [a,b=1]=rational(info).split('/').map(Number),fps=b?a/b:info.fps||30;
  return {codec,pixelFormat:bits>8?'yuv420p10le':'yuv420p',bits,hdr,fps,frameRate:rational(info),rotation:Number(info.rotation)||0,sampleAspectRatio:'1:1',width:Number(info.width)||1920,height:Number(info.height)||1080,bitrate:Number(info.bitrate)||50000000,contentType:codec==='hevc'?`video/mp4; codecs="hvc1.${profile}.${compat}.L153.B0"`:'video/mp4; codecs="avc1.640033"'};
 }
 function remember(entry){if(!entry)return null;const asset={...entry,mediaId:entry.id};if(entry.kind==='video')asset.videoMetadata=videoMetadata(entry.info);assets.set(entry.id,asset);return asset;}
 // What the core worker needs for one video: the original File and ffprobe-like info (duration, creation time).
 async function alignmentJob(id){
  const asset=assets.get(id);if(!asset||!web||!window.trackFusionCore)return null;
  let file;try{file=await web.readFile(asset.mediaId);}catch{return null;}
  const created=Number(asset.info?.created);
  const info={duration:Number(asset.info?.duration)||0,video:{start_time:0,tags:{}},format:{tags:Number.isFinite(created)&&created>0?{creation_time:new Date(created*1000).toISOString()}:{}}};
  return {id:asset.mediaId,name:asset.name,file,info};
 }
 function videoResult(asset){return {id:asset.id,name:asset.name,codec:asset.videoMetadata?.codec||'',duration:asset.info?.duration||0,videoMetadata:asset.videoMetadata};}
 // ---- file reading -----------------------------------------------------------------------------------------------
 // Prefer a direct file:// XHR (enabled natively when WebKit allows it); otherwise stream base64 chunks from Swift.
 let xhrWorks=null;
 function xhrBytes(url){return new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open('GET',url);x.responseType='arraybuffer';x.onload=()=>x.response&&(x.status===0||x.status===200)?resolve(x.response):reject(Error('xhr '+x.status));x.onerror=()=>reject(Error('xhr failed'));x.send();});}
 function decodeBase64(text){const bin=atob(text),out=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out;}
 async function readBytes(asset,onChunk){
  if(web){
   const file=await web.readFile(asset.mediaId);if(!onChunk)return file.arrayBuffer();
   if(!file.size){onChunk(new Uint8Array(0),true);return null;}
   for(let offset=0;offset<file.size;offset+=8*1024*1024){const part=new Uint8Array(await file.slice(offset,Math.min(file.size,offset+8*1024*1024)).arrayBuffer());onChunk(part,offset+part.length>=file.size);}
   return null;
  }
  if(window.__tfNoFileXHR)xhrWorks=false;
  if(xhrWorks!==false&&asset.url){try{const buffer=await xhrBytes(asset.url);if(buffer.byteLength===asset.size||!asset.size){xhrWorks=true;if(onChunk){onChunk(new Uint8Array(buffer),true);return null;}return buffer;}}catch{}xhrWorks=false;}
  const CHUNK=8*1024*1024,size=asset.size,whole=onChunk?null:new Uint8Array(size);
  for(let offset=0;offset<size;offset+=CHUNK){const part=decodeBase64(await native('readRange',{id:asset.mediaId,offset,length:Math.min(CHUNK,size-offset)}));if(onChunk)onChunk(part,offset+part.length>=size);else whole.set(part,offset);}
  if(onChunk&&!size)onChunk(new Uint8Array(0),true);
  return whole?.buffer||null;
 }
 async function readText(asset){const decoder=new TextDecoder('utf-8');let text='';await readBytes(asset,(part,last)=>{text+=decoder.decode(part,{stream:!last});});return text;}
 async function readTelemetryAsset(asset){
  if(asset.size>256*1024*1024)throw Error('Telemetry file exceeds 256 MB.');
  if(/\.rcz$/i.test(asset.name)){const bytes=await readBytes(asset);const data=await window.trackFusionCore.run('rczSession',{name:asset.name,bytes},[bytes]);return {...data,inputToken:asset.mediaId};}
  if(!/\.(csv|txt)$/i.test(asset.name))throw Error('Choose CSV or RCZ telemetry.');
  return {name:asset.name,text:await readText(asset),inputToken:asset.mediaId};
 }
 async function readDroppedRCZ(file,cmd){if(file.size>256*1024*1024)throw Error('RCZ exceeds 256 MB.');const bytes=await file.arrayBuffer();return window.trackFusionCore.run(cmd,{name:file.name,bytes},[bytes]);}
 const en=()=>prefs.language==='en';
 const say=(zh,english)=>en()?english:zh;
 // ---- picking ----------------------------------------------------------------------------------------------------
 async function pick(kind){const entry=await native('pick',{kind});return entry?remember(entry):null;}
 // ---- layouts (Documents/TrackFusionData/layouts) ----------------------------------------------------------------
 const layoutName=id=>typeof id==='string'&&/^[A-Za-z0-9._-]{1,200}\.json$/.test(id)&&!id.startsWith('.');
 const uuid=()=>crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:r&3|8).toString(16);});
 function validLayout(data){return data&&data.version===1&&Array.isArray(data.widgets)&&data.widgets.length<=100;}
 // ---- export (phase 3: native AVFoundation) ----------------------------------------------------------------------
 let exportUnavailable=say('iPad 版影片匯出功能尚未啟用。','Video export is not available in this iPad build yet.');
 const api={
  platform:'ipad',
  getSettings:async()=>{await loadPrefs();return visiblePrefs();},
  setLanguage:async language=>{if(!['zh-TW','en'].includes(language))throw Error('Invalid language');await loadPrefs();prefs.language=language;await savePrefs();return visiblePrefs();},
  saveCircuitBest:async record=>{await loadPrefs();const candidate=cleanCircuitRecord(record);if(!candidate)throw Error('Invalid circuit best lap');const index=prefs.circuitBests.findIndex(r=>r.trackKey===candidate.trackKey),best=chooseCircuitRecord(prefs.circuitBests[index],candidate);if(index>=0)prefs.circuitBests[index]=best;else{if(prefs.circuitBests.length>=500)throw Error('Track record limit reached');prefs.circuitBests.push(best);}await savePrefs();return best;},
  // AI assistants run local Claude/Codex CLIs on desktop; not available on iPad.
  aiAccountStatus:async()=>({state:'unavailable',error:say('AI 助理需要桌面版 TrackFusion。','AI assistant requires desktop TrackFusion.')}),
  aiAccountAction:async()=>{throw Error(say('AI 助理需要桌面版 TrackFusion。','AI assistant requires desktop TrackFusion.'));},
  aiChat:async()=>{throw Error(say('AI 助理需要桌面版 TrackFusion。','AI assistant requires desktop TrackFusion.'));},
  aiChatCancel:async()=>true,
  // ---- video ----
  pickVideo:async()=>{const asset=await pick('video');return asset?videoResult(asset):null;},
  // The web app receives the dropped File itself (Split View drag from Files), so it can keep a copy.
  importDroppedVideo:async file=>{if(web&&file instanceof Blob){const asset=remember(await web.importFile(file,'video'));return asset?videoResult(asset):null;}throw Error(say('iPad 請用「＋ 匯入影片」按鈕選擇影片（拖放的影片無法保留原始檔）。','On iPad, use the Import video button (dropped videos cannot keep the original file).'));},
  duplicateVideo:async id=>{const asset=assets.get(id);if(!asset)throw Error('Video is no longer available');const copy=asset.mediaId+'~'+(++aliasSeq);assets.set(copy,{...asset,id:copy});return copy;},
  // Web: a fresh object URL per prepared view, because the renderer revokes a view's old blob: URL on replacement.
  prepareVideo:async id=>{const asset=assets.get(id);if(!asset)throw Error('Video is no longer available');const url=web?await web.objectURL(asset.mediaId):asset.url;return {id,url,name:asset.name,videoMetadata:asset.videoMetadata,cached:true,converted:false};},
  prepareVideoSegment:async()=>null,
  readPreviewSegment:async()=>{throw Error('Preview segments are not used on iPad');},
  cancelVideo:async()=>true,
  onProgress:fn=>{listeners.progress.add(fn);return()=>listeners.progress.delete(fn);},
  // Video IMU and GPS / IMU auto alignment run the desktop code in the core worker on the stored original file
  // (web build, v0.1.148). The Playground build has no File to hand over and keeps reporting them unavailable.
  readVideoIMU:async id=>{const job=await alignmentJob(id);return job?window.trackFusionCore.run('readVideoIMU',job,[],300000):{supported:false,reason:'ipad-unavailable'};},
  autoAlign:async request=>{
   if(!Array.isArray(request?.csvPoints)||request.csvPoints.length>30000)return {ok:false,reason:'invalid-input'};
   const job=await alignmentJob(request.videoId);if(!job)return {ok:false,reason:'ipad-unavailable'};
   return window.trackFusionCore.run('autoAlign',{...job,request:{method:request.method,csvPoints:request.csvPoints,imuGroups:request.imuGroups}},[],300000);
  },
  // ---- telemetry ----
  pickCSV:async()=>{const asset=await pick('telemetry');return asset?readTelemetryAsset(asset):null;},
  importDroppedTelemetry:async file=>{if(web&&file instanceof Blob)return readTelemetryAsset(remember(await web.importFile(file,'telemetry')));return readDroppedRCZ(file,'rczSession');},
  // Dropped CSVs are parsed by the renderer; the web app keeps a copy so the last session can reopen it.
  telemetryToken:async file=>{if(!web||!(file instanceof Blob))return null;const asset=remember(await web.importFile(file,'telemetry',{quiet:true}));return asset?.mediaId||null;},
  pickReference:async source=>{if(source!==0&&source!==1)throw Error('Invalid reference view');const version=++referenceVersions[source],asset=await pick('reference');if(!asset)return null;const bytes=await readBytes(asset),summary=await window.trackFusionCore.run('rczReference',{name:asset.name,bytes},[bytes]);if(version!==referenceVersions[source])return null;referenceLaps[source]=summary;return summary;},
  importDroppedReference:async(file,source)=>{if(source!==0&&source!==1)throw Error('Invalid reference view');const version=++referenceVersions[source],summary=await readDroppedRCZ(file,'rczReference');if(version!==referenceVersions[source])return null;referenceLaps[source]=summary;return summary;},
  clearReference:async source=>{if(source!==0&&source!==1)throw Error('Invalid reference view');++referenceVersions[source];referenceLaps[source]=null;return true;},
  // ---- layouts ----
  saveLayout:async data=>{if(!validLayout(data))throw Error('無效版面');const id='layout-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+uuid()+'.json',saved={...data,name:typeof data.name==='string'?data.name.trim().slice(0,80):undefined,savedAt:new Date().toISOString()};await native('writeText',{path:'layouts/'+id,text:JSON.stringify(saved,null,2)});return 'layouts/'+id;},
  writeLayout:async(id,data)=>{if(!/^layout-[a-zA-Z0-9-]+\.json$/.test(id||'')||!validLayout(data)||typeof data.name!=='string'||!data.name.trim())throw Error('無效版面');const saved={...data,name:data.name.trim().slice(0,80),savedAt:new Date().toISOString()};await native('writeText',{path:'layouts/'+id,text:JSON.stringify(saved,null,2)});return id;},
  deleteLayout:async id=>{if(!layoutName(id))throw Error('無效版面識別');await native('deleteText',{path:'layouts/'+id});return true;},
  listLayouts:async()=>{const entries=await native('listText',{dir:'layouts'})||[],layouts=[];for(const entry of entries){if(!layoutName(entry.name)||entry.size>10*1024*1024)continue;try{const data=JSON.parse(await native('readText',{path:'layouts/'+entry.name}));if(!validLayout(data))continue;layouts.push({id:entry.name,name:typeof data.name==='string'&&data.name.trim()?data.name.trim().slice(0,80):entry.name.replace(/\.json$/i,''),savedAt:data.savedAt||new Date(entry.mtime||0).toISOString()});}catch{}}return layouts.sort((a,b)=>b.savedAt.localeCompare(a.savedAt));},
  readLayout:async id=>{if(!layoutName(id))throw Error('無效版面識別');const text=await native('readText',{path:'layouts/'+id});if(text==null)throw Error('版面檔案無效');return text;},
  loadLayout:async()=>{const picked=await native('pickText',{kind:'json'});return picked?picked.text:null;},
  // ---- last session ----
  rememberLayout:async layout=>{await loadPrefs();const next=cleanSession({...prefs.lastSession,layout}).layout;if(JSON.stringify(next)===JSON.stringify(prefs.lastSession.layout))return true;prefs.lastSession.layout=next;await savePrefs();return true;},
  rememberInputs:async(source,inputs)=>{if(source!==0&&source!==1)throw Error('Invalid view');await loadPrefs();const current=prefs.lastSession.inputs[source],next={video:typeof inputs?.video==='string'?baseId(inputs.video):null,telemetry:typeof inputs?.telemetry==='string'?inputs.telemetry:null};if(next.video===current.video&&next.telemetry===current.telemetry)return true;prefs.lastSession.inputs[source]=cleanSession({inputs:source?[null,next]:[next]}).inputs[source];await savePrefs();return true;},
  lastSession:async()=>{await loadPrefs();const {layout,inputs}=prefs.lastSession,names=[];for(const item of inputs){const name=async id=>{if(!id)return null;try{return (await native('mediaInfo',{id}))?.name||null;}catch{return null;}};names.push({video:await name(item.video),telemetry:await name(item.telemetry)});}return {layout,inputs:names};},
  openLastInput:async(source,kind)=>{await loadPrefs();const id=prefs.lastSession.inputs[source]?.[kind];if(!id||!['video','telemetry'].includes(kind))return null;let entry=null;try{entry=await native('mediaInfo',{id,withVideoInfo:kind==='video'});}catch{}if(!entry)throw Error(say('找不到上次的檔案（可能已在 iPad 素材管理中刪除）。','Last file not found (it may have been removed in iPad media storage).'));const asset=remember(entry);return kind==='video'?videoResult(asset):readTelemetryAsset(asset);},
  // ---- export ----
  exportVideo:async request=>{if(typeof window.trackFusionIPadExport==='function')return window.trackFusionIPadExport(request,{assets,native,progress:data=>listeners.exportProgress.forEach(fn=>{try{fn(data);}catch{}})});throw Error(exportUnavailable);},
  cancelExport:async()=>{try{window.trackFusionIPadExport?.cancel?.();await native('cancelExport');}catch{}return true;},
  revealExport:async()=>window.trackFusionIPadExport?.reveal?window.trackFusionIPadExport.reveal():native('shareExport'),
  onExportProgress:fn=>{listeners.exportProgress.add(fn);return()=>listeners.exportProgress.delete(fn);}
 };
 if(handler||web||window.trackFusionNativeMock){window.apexDesktop=api;window.trackFusionIPad={assets,native,readBytes,readText,videoMetadata,loadPrefs,remember,isExportRender,web:!!web,on:(name,fn)=>{listeners[name]?.add(fn);return()=>listeners[name]?.delete(fn);}};document.documentElement.classList.add('ipad-app');if(web)document.documentElement.classList.add('ipad-web');
  // Platform rule (user, v0.1.150): iPad / iPhone only view and compare; the web app on Windows / macOS may export.
  // iPadOS "desktop website" mode reports Macintosh, so a touch Mac UA counts as iPad.
  const ua=navigator.userAgent||'',ios=/iPad|iPhone|iPod/.test(ua)||(/Macintosh/.test(ua)&&(navigator.maxTouchPoints>1||'ontouchend' in document));
  if(web&&!ios&&/Windows|Macintosh|Mac OS X/.test(ua))document.documentElement.classList.add('web-desktop');
  // v0.1.152 (user): iPad / iPhone are for watching, so 乾淨預覽 starts on there (still switchable).
  if(!document.documentElement.classList.contains('web-desktop')){const clean=()=>{const box=document.getElementById('clean');if(!box||box.checked)return;box.checked=true;document.getElementById('screens')?.classList.add('clean');};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',clean);else clean();}}
})();
