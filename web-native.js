'use strict';
// Browser implementation of the iPad native command contract (the Swift WebHostController.perform side of the
// Playground build), for the Safari / home-screen web app. Loaded before ipad-bridge.js in the web build only.
// Picked files are copied into the Origin Private File System (Media/<id>/<name>) so the last session can be reopened
// after Safari reloads the page; media metadata and the Data/ text files (preferences, layouts) live in IndexedDB.
// When OPFS is unavailable or full, a file stays usable for this page session only.
(function(){
 const en=()=>document.documentElement.lang==='en',say=(zh,english)=>en()?english:zh;
 const CHUNK=8*1024*1024,MEDIA_ID=/^[A-Za-z0-9-]{8,64}$/;
 const uuid=()=>crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:r&3|8).toString(16);});
 const emit=(name,data)=>{try{window.trackFusionNative?.emit(name,data);}catch{}};
 const status=text=>{try{if(typeof msg==='function')msg(text);}catch{}};
 // ---- IndexedDB key/value stores: data (path -> {text,mtime}) and media (id -> entry) -------------------------------
 let dbPromise=null;
 function db(){
  return dbPromise||=new Promise((resolve,reject)=>{const request=indexedDB.open('trackfusion',1);request.onupgradeneeded=()=>{for(const store of ['data','media'])if(!request.result.objectStoreNames.contains(store))request.result.createObjectStore(store);};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||Error('IndexedDB unavailable'));request.onblocked=()=>reject(Error('IndexedDB blocked'));}).catch(error=>{dbPromise=null;throw error;});
 }
 async function idb(store,mode,operation){
  const database=await db();
  return new Promise((resolve,reject)=>{const tx=database.transaction(store,mode),request=operation(tx.objectStore(store));let value;if(request)request.onsuccess=()=>{value=request.result;};tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error||Error('IndexedDB error'));tx.onabort=()=>reject(tx.error||Error('IndexedDB aborted'));});
 }
 const get=(store,key)=>idb(store,'readonly',s=>s.get(key));
 const put=(store,key,value)=>idb(store,'readwrite',s=>s.put(value,key));
 const remove=(store,key)=>idb(store,'readwrite',s=>s.delete(key));
 const values=store=>idb(store,'readonly',s=>s.getAll());
 const keys=store=>idb(store,'readonly',s=>s.getAllKeys());
 // ---- Data/ text files ---------------------------------------------------------------------------------------------
 function dataKey(path){const parts=String(path||'').split('/');if(!parts.length||parts.length>2||parts.some(part=>!/^[A-Za-z0-9._-]{1,200}$/.test(part)||part.startsWith('.')))throw Error('Invalid data path');return parts.join('/');}
 // Optional seed layouts (web build --layouts): copied once, later edits/deletions win.
 let seeding=null;
 function seedLayouts(){
  return seeding||=(async()=>{
   try{
    // Index v2 (v0.1.151): {layouts:[{file,rev}],remove:[file]}; v1 was a plain array of file names.
    // A new layout is added; one this device got from an earlier build is rewritten when its revision changes
    // (producer edits win over edits made on this device); retired layouts are moved to .deleted/.
    const response=await fetch('seed/layouts/index.json',{cache:'no-cache'});if(!response.ok)return;const index=await response.json();
    const valid=name=>typeof name==='string'&&/^layout-[A-Za-z0-9-]+\.json$/.test(name);
    const list=Array.isArray(index)?index.map(file=>({file,rev:''})):Array.isArray(index?.layouts)?index.layouts:[],retired=Array.isArray(index?.remove)?index.remove:[];
    let done={};try{const raw=JSON.parse((await get('data','seeded-layouts.json'))?.text||'{}');done=Array.isArray(raw)?Object.fromEntries(raw.filter(valid).map(name=>[name,''])):raw&&typeof raw==='object'?raw:{};}catch{}
    for(const item of list){const name=item?.file,rev=String(item?.rev||'');if(!valid(name)||(Object.hasOwn(done,name)&&done[name]===rev))continue;const key='layouts/'+name;
     if(!(await get('data',key))||Object.hasOwn(done,name)){const file=await fetch('seed/layouts/'+name);if(!file.ok)continue;await put('data',key,{text:await file.text(),mtime:Date.now()});}done[name]=rev;}
    for(const name of retired){if(!valid(name))continue;const key='layouts/'+name,record=await get('data',key);if(record){await put('data','.deleted/'+Date.now()+'-layouts-'+name,record);await remove('data',key);}delete done[name];}
    await put('data','seeded-layouts.json',{text:JSON.stringify(done),mtime:Date.now()});
   }catch(error){console.warn('seed layouts',error);}
  })();
 }
 // ---- media storage ------------------------------------------------------------------------------------------------
 const files=new Map(),sessionOnly=new Map();
 const kindOf=name=>/\.(mov|mp4|m4v)$/i.test(name)?'video':'telemetry';
 const ALLOWED={video:/\.(mov|mp4|m4v)$/i,telemetry:/\.(csv|txt|rcz)$/i,reference:/\.rcz$/i};
 function safeName(name){const clean=String(name||'').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f:*?"<>|]/g,'_').replace(/^\.+/,'').trim();return (clean||'file').slice(-180);}
 const opfsAvailable=()=>!!navigator.storage?.getDirectory;
 async function mediaRoot(create){return (await navigator.storage.getDirectory()).getDirectoryHandle('Media',{create});}
 async function storedFile(id,name){const folder=await (await mediaRoot(false)).getDirectoryHandle(id);return (await folder.getFileHandle(name)).getFile();}
 async function removeStored(id){if(!opfsAvailable())return;try{await (await mediaRoot(false)).removeEntry(id,{recursive:true});}catch(error){if(error?.name!=='NotFoundError')throw error;}}
 let storeWorker=null,jobSeq=0;const jobs=new Map();
 function worker(){
  if(storeWorker)return storeWorker;
  storeWorker=new Worker('web-store-worker.js');
  storeWorker.onmessage=event=>{const message=event.data||{},job=jobs.get(message.job);if(!job)return;if(message.progress!=null){job.progress(message.progress);return;}jobs.delete(message.job);if(message.ok)job.resolve();else job.reject(Object.assign(Error(message.error||'copy failed'),{name:message.name||'Error',unsupported:!!message.unsupported}));};
  storeWorker.onerror=event=>{event.preventDefault?.();for(const job of jobs.values())job.reject(Object.assign(Error('storage worker failed'),{unsupported:true}));jobs.clear();storeWorker=null;};
  return storeWorker;
 }
 function workerCopy(file,id,name,progress){return new Promise((resolve,reject)=>{const job=++jobSeq;jobs.set(job,{resolve,reject,progress});try{worker().postMessage({job,op:'copy',file,dir:id,name});}catch(error){jobs.delete(job);reject(Object.assign(error,{unsupported:true}));}});}
 async function writableCopy(file,id,name,progress){
  const folder=await (await mediaRoot(true)).getDirectoryHandle(id,{create:true}),handle=await folder.getFileHandle(name,{create:true});
  if(typeof handle.createWritable!=='function')throw Error('OPFS writable streams unavailable');
  const writable=await handle.createWritable();
  try{for(let offset=0;offset<file.size;offset+=CHUNK){await writable.write(await file.slice(offset,Math.min(file.size,offset+CHUNK)).arrayBuffer());progress(Math.min(100,(offset+CHUNK)/file.size*100));}await writable.close();}
  catch(error){try{await writable.abort();}catch{}throw error;}
 }
 async function copyIntoStorage(file,id,name){
  if(!opfsAvailable())return null;
  try{navigator.storage.persist?.().catch(()=>{});}catch{}
  const progress=percent=>emit('copy',{name,percent});progress(0);
  try{
   try{await workerCopy(file,id,name,progress);}
   catch(error){if(!error.unsupported)throw error;await writableCopy(file,id,name,progress);}
   const copy=await storedFile(id,name);if(copy.size!==file.size)throw Error('Stored copy size mismatch');return copy;
  }catch(error){await removeStored(id).catch(()=>{});throw error;}
  finally{emit('copy',{done:true});}
 }
 async function importFile(file,kind,options={}){
  if(!file)return null;
  if(ALLOWED[kind]&&!ALLOWED[kind].test(file.name||''))throw Error(kind==='video'?say('請選擇 MOV / MP4 影片。','Choose a MOV / MP4 video.'):kind==='reference'?say('請選擇 RCZ 檔。','Choose an RCZ file.'):say('請選擇 CSV / TXT / RCZ 數據檔。','Choose CSV / TXT / RCZ telemetry.'));
  const id=uuid(),name=safeName(file.name),entry={id,name,size:file.size,kind:kindOf(name),created:Date.now(),stored:'opfs'};
  let copy=null;
  try{copy=await copyIntoStorage(file,id,name);}
  catch(error){console.warn('TrackFusion storage',error);if(!options.quiet)status(error?.name==='QuotaExceededError'?say('iPad 空間不足，這個檔案只在本次開啟期間可用（請到「素材」刪除舊檔）。','Storage is full: this file is only available until the page reloads (delete old media in Media).'):say('無法存進 TrackFusion 儲存空間，這個檔案只在本次開啟期間可用。','Could not keep a copy: this file is only available until the page reloads.'));}
  if(copy){files.set(id,copy);}else{entry.stored='session';files.set(id,file);}
  if(entry.kind==='video')entry.info=await probeVideo(files.get(id)).catch(error=>{console.warn('video info',error);return null;});
  if(copy)await put('media',id,entry);else sessionOnly.set(id,entry);
  return {...entry,url:null};
 }
 async function mediaEntry(id){if(!MEDIA_ID.test(id||''))return null;return sessionOnly.get(id)||await get('media',id)||null;}
 async function readFile(id){
  if(files.has(id))return files.get(id);
  const entry=await mediaEntry(id);if(!entry)throw Error(say('找不到這個素材。','Media not found.'));
  if(entry.stored!=='opfs')throw Error(say('這個素材只在上次開啟期間可用，請重新匯入。','This file was only kept for the previous session; import it again.'));
  const file=await storedFile(id,entry.name);files.set(id,file);return file;
 }
 // ---- picking ------------------------------------------------------------------------------------------------------
 // Opened synchronously from the bridge call so Safari still sees the user's tap. A file input has no reliable
 // cancel signal on every iPadOS version, so the next tap on the page (after the picker had time to open) also ends it.
 let pendingPick=null;
 function chooseFile(accept){
  pendingPick?.(null);
  return new Promise(resolve=>{
   const input=document.createElement('input');input.type='file';if(accept)input.accept=accept;input.tabIndex=-1;input.setAttribute('aria-hidden','true');
   input.style.cssText='position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
   (document.body||document.documentElement).append(input);
   const opened=Date.now();let settled=false;
   const finish=file=>{if(settled)return;settled=true;if(pendingPick===finish)pendingPick=null;document.removeEventListener('pointerdown',onPointer,true);input.remove();resolve(file||null);};
   const onPointer=()=>{if(Date.now()-opened>600)finish(input.files?.[0]);};
   pendingPick=finish;
   input.addEventListener('change',()=>finish(input.files?.[0]));
   input.addEventListener('cancel',()=>finish(null));
   document.addEventListener('pointerdown',onPointer,true);
   input.click();
  });
 }
 // ---- video metadata from the MP4 / QuickTime header (moov) ---------------------------------------------------------
 const fourcc=(view,at)=>String.fromCharCode(view.getUint8(at),view.getUint8(at+1),view.getUint8(at+2),view.getUint8(at+3));
 async function bytesAt(file,start,end){return new DataView(await file.slice(start,end).arrayBuffer());}
 async function topBox(file,type){
  for(let position=0,count=0;position+8<=file.size&&count<4096;count++){
   const head=await bytesAt(file,position,Math.min(file.size,position+16));if(head.byteLength<8)return null;
   let size=head.getUint32(0),header=8;const name=fourcc(head,4);
   if(size===1){if(head.byteLength<16)return null;size=head.getUint32(8)*4294967296+head.getUint32(12);header=16;}else if(size===0)size=file.size-position;
   if(size<header)return null;if(name===type)return {start:position+header,end:Math.min(file.size,position+size)};position+=size;
  }
  return null;
 }
 function boxes(view,start,end){
  const list=[];
  for(let position=start;position+8<=end;){let size=view.getUint32(position),header=8;const type=fourcc(view,position+4);if(size===1){size=view.getUint32(position+8)*4294967296+view.getUint32(position+12);header=16;}else if(size===0)size=end-position;if(size<header||position+size>end)break;list.push({type,start:position+header,end:position+size});position+=size;}
  return list;
 }
 const child=(view,box,type)=>box&&boxes(view,box.start,box.end).find(item=>item.type===type);
 const path=(view,box,...types)=>types.reduce((current,type)=>child(view,current,type),box);
 // created: seconds since 1904-01-01 (mvhd/mdhd creation_time), as ffprobe reports creation_time on desktop.
 function timing(view,box){if(!box)return null;const v1=view.getUint8(box.start)===1,at=box.start+4+(v1?16:8),created=v1?view.getUint32(box.start+4)*4294967296+view.getUint32(box.start+8):view.getUint32(box.start+4);return {timescale:view.getUint32(at),duration:v1?view.getUint32(at+4)*4294967296+view.getUint32(at+8):view.getUint32(at+4),created};}
 function parseMoov(view,moov){
  const movie=timing(view,child(view,moov,'mvhd'));
  for(const trak of boxes(view,moov.start,moov.end).filter(box=>box.type==='trak')){
   const hdlr=path(view,trak,'mdia','hdlr');if(!hdlr||fourcc(view,hdlr.start+8)!=='vide')continue;
   const media=timing(view,path(view,trak,'mdia','mdhd')),stbl=path(view,trak,'mdia','minf','stbl'),stsd=child(view,stbl,'stsd');if(!media||!stsd)continue;
   const entry=stsd.start+8,entrySize=view.getUint32(entry),codecTag=fourcc(view,entry+4);
   const info={codec:/^(hvc1|hev1)$/.test(codecTag)?'hevc':/^(avc1|avc3)$/.test(codecTag)?'h264':codecTag,bits:8,hdr:false,width:view.getUint16(entry+32),height:view.getUint16(entry+34),rotation:0,fps:30,frameDuration:{value:1,timescale:30},bitrate:0,duration:0};
   for(const box of boxes(view,entry+86,Math.min(stsd.end,entry+entrySize))){
    if(box.type==='hvcC'&&box.end-box.start>17)info.bits=(view.getUint8(box.start+17)&7)+8;
    else if(box.type==='avcC'){const profile=view.getUint8(box.start+1);info.bits=[110,122,244].includes(profile)?10:8;}
    else if(box.type==='colr'&&/^(nclx|nclc)$/.test(fourcc(view,box.start))){const transfer=view.getUint16(box.start+6);info.hdr=transfer===16||transfer===18;}
   }
   const tkhd=child(view,trak,'tkhd');if(tkhd){const v1=view.getUint8(tkhd.start)===1,matrix=tkhd.start+4+(v1?32:20)+16,a=view.getInt32(matrix)/65536,b=view.getInt32(matrix+4)/65536,angle=Math.round(Math.atan2(b,a)*180/Math.PI);info.rotation=Math.abs(angle)===180?180:angle?-angle:0;}
   const stts=child(view,stbl,'stts');let frames=0;
   if(stts){const count=view.getUint32(stts.start+4);let best=0,bestDelta=0;for(let i=0,at=stts.start+8;i<count&&at+8<=stts.end;i++,at+=8){const n=view.getUint32(at),delta=view.getUint32(at+4);frames+=n;if(n>best&&delta>0){best=n;bestDelta=delta;}}if(bestDelta>0){info.frameDuration={value:bestDelta,timescale:media.timescale};info.fps=media.timescale/bestDelta;}}
   const trackSeconds=media.timescale?media.duration/media.timescale:0,movieSeconds=movie?.timescale?movie.duration/movie.timescale:0;
   info.duration=movieSeconds>0?movieSeconds:trackSeconds;
   // Camera-clock fallback for automatic alignment (no GPS): movie creation time, UTC seconds.
   for(const created of [movie?.created,media.created])if(created>2082844800+946684800){info.created=created-2082844800;break;}
   const stsz=child(view,stbl,'stsz');if(stsz&&trackSeconds>0){const fixed=view.getUint32(stsz.start+4),count=view.getUint32(stsz.start+8);let bytes=fixed*count;if(!fixed)for(let i=0,at=stsz.start+12;i<count&&at+4<=stsz.end;i++,at+=4)bytes+=view.getUint32(at);info.bitrate=Math.round(bytes*8/trackSeconds);}
   if(!frames&&!info.duration)continue;
   return info;
  }
  return null;
 }
 function elementInfo(file){
  return new Promise(resolve=>{
   const video=document.createElement('video'),url=URL.createObjectURL(file);let done=false;
   const finish=info=>{if(done)return;done=true;clearTimeout(timer);URL.revokeObjectURL(url);video.removeAttribute('src');try{video.load();}catch{}resolve(info);};
   const timer=setTimeout(()=>finish(null),8000);
   video.preload='metadata';video.muted=true;video.onerror=()=>finish(null);
   video.onloadedmetadata=()=>finish({codec:'',bits:8,hdr:false,width:video.videoWidth||1920,height:video.videoHeight||1080,rotation:0,fps:30,frameDuration:{value:1,timescale:30},bitrate:0,duration:Number.isFinite(video.duration)?video.duration:0});
   video.src=url;
  });
 }
 async function probeVideo(file){
  try{const moov=await topBox(file,'moov');if(moov&&moov.end-moov.start<=256*1024*1024){const view=await bytesAt(file,moov.start,moov.end),info=parseMoov(view,{start:0,end:view.byteLength});if(info)return info;}}
  catch(error){console.warn('moov',error);}
  return elementInfo(file);
 }
 // ---- app shell: zoom, offline cache / updates, home-screen hint -------------------------------------------------
 function setZoom(value){
  const zoom=Math.min(1.5,Math.max(.5,Number(value)||1));let meta=document.querySelector('meta[name=viewport]');
  if(!meta){meta=document.createElement('meta');meta.name='viewport';document.head.append(meta);}
  meta.setAttribute('content',`width=device-width,initial-scale=${zoom},minimum-scale=${zoom},maximum-scale=${zoom},user-scalable=no`);
  return true;
 }
 let wantReload=false;
 function notice(id,text,actions){
  const show=()=>{
   document.getElementById(id)?.remove();const bar=document.createElement('div');bar.id=id;bar.className='web-notice';bar.setAttribute('role','status');
   const span=document.createElement('span');span.textContent=text;bar.append(span);
   for(const [label,fn] of actions){const button=document.createElement('button');button.type='button';button.textContent=label;button.onclick=()=>{bar.remove();fn?.();};bar.append(button);}
   document.body.append(bar);
  };
  if(document.body)show();else document.addEventListener('DOMContentLoaded',show,{once:true});
 }
 function applyUpdate(worker){if(worker.state==='activated'||worker.state==='redundant'){location.reload();return;}wantReload=true;worker.postMessage('skipWaiting');}
 // The whole bar is the update button (user, v0.1.148); ✕ only hides it until the next check.
 function offerUpdate(worker){
  const show=()=>{
   document.getElementById('web-update-notice')?.remove();
   const bar=document.createElement('div');bar.id='web-update-notice';bar.className='web-notice web-update-notice';bar.setAttribute('role','status');
   const go=document.createElement('button');go.type='button';go.className='web-update-go';go.textContent=say('有新版本，點此更新','New version available, tap to update');
   go.onclick=()=>{go.disabled=true;go.textContent=say('正在更新…','Updating…');applyUpdate(worker);};
   const close=document.createElement('button');close.type='button';close.className='web-update-close';close.textContent='✕';close.setAttribute('aria-label',say('稍後','Later'));close.onclick=()=>bar.remove();
   bar.append(go,close);document.body.append(bar);
  };
  if(document.body)show();else document.addEventListener('DOMContentLoaded',show,{once:true});
 }
 const serviceWorkers='serviceWorker' in navigator&&/^https?:$/.test(location.protocol);
 if(serviceWorkers){
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(wantReload){wantReload=false;location.reload();}});
  window.addEventListener('load',()=>{
   // Only a page that was already running an older copy may be offered an update: on a first visit the new worker
   // installs, claims the page and activates by itself (WebKit reports a controller during that install) (v0.1.149).
   const hadController=!!navigator.serviceWorker.controller;
   navigator.serviceWorker.register('sw.js').then(registration=>{
    const offer=()=>{if(hadController&&registration.waiting&&registration.waiting!==registration.active)offerUpdate(registration.waiting);};
    offer();
    registration.addEventListener('updatefound',()=>{const installing=registration.installing;installing?.addEventListener('statechange',()=>{if(installing.state==='installed')offer();});});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')registration.update().catch(()=>{});});
    // A home-screen app can stay open for hours: look for a new deployment every 30 minutes while visible.
    setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine!==false)registration.update().catch(()=>{});},30*60*1000);
   }).catch(error=>console.warn('service worker',error));
  });
 }
 // Running version, always on screen (user, v0.1.149). build.txt comes from the service-worker cache, so it is the version actually running.
 function buildBadge(){
  fetch('build.txt').then(r=>r.ok?r.text():'').then(text=>{const build=text.trim();if(!build)return;
   document.getElementById('web-build-badge')?.remove();
   const b=document.createElement('button');b.type='button';b.id='web-build-badge';b.textContent='v'+build.split(' ')[0];b.title=build;
   b.onclick=async()=>{b.textContent=say('檢查中…','Checking…');const result=await checkUpdate().catch(()=>'offline');b.textContent='v'+build.split(' ')[0];
    if(result==='latest')alert(say('已經是最新版本：','Up to date: ')+build);else if(result==='offline')alert(say('沒有網路，無法檢查更新。目前版本：','Offline. Current version: ')+build);else if(result==='unsupported')alert(build);};
   const brand=document.querySelector('header .brand');if(brand)brand.append(b);else document.body.append(b);}).catch(()=>{});
 }
 window.addEventListener('load',buildBadge);
 async function checkUpdate(){
  if(!serviceWorkers)return 'unsupported';
  const registration=await navigator.serviceWorker.getRegistration();if(!registration)return 'unsupported';
  try{await registration.update();}catch{return 'offline';}
  const installing=registration.installing;
  if(installing)await new Promise(resolve=>{const done=()=>{if(['installed','activated','redundant'].includes(installing.state))resolve();};installing.addEventListener('statechange',done);setTimeout(resolve,60000);done();});
  if(registration.waiting){applyUpdate(registration.waiting);return 'updating';}
  return 'latest';
 }
 const standalone=()=>navigator.standalone===true||matchMedia?.('(display-mode: standalone)').matches;
 const touchDevice=navigator.maxTouchPoints>1;
 if(touchDevice&&!standalone()){let dismissed=false;try{dismissed=localStorage.getItem('trackfusion.web-install-hint')==='1';}catch{}
  if(!dismissed)window.addEventListener('load',()=>notice('web-install-notice',say('建議用 Safari「分享 → 加入主畫面」，之後從主畫面開啟：可離線使用，資料也比較不會被 Safari 清掉。','Tip: Safari Share → Add to Home Screen, then open it from there: it works offline and keeps its data more reliably.'),[[say('知道了','OK'),()=>{try{localStorage.setItem('trackfusion.web-install-hint','1');}catch{}}]]));}
 // ---- command contract (same names/results as WebHostController.perform) ------------------------------------------
 async function perform(cmd,args={}){
  switch(cmd){
   case 'pick':{
    const file=await chooseFile(args.kind==='video'?'video/mp4,video/quicktime,.mp4,.mov,.m4v':'');
    return file?importFile(file,args.kind==='video'?'video':args.kind==='reference'?'reference':'telemetry'):null;
   }
   case 'pickText':{const file=await chooseFile('.json,application/json');if(!file)return null;if(file.size>10*1024*1024)throw Error(say('檔案太大。','File is too large.'));return {name:file.name,text:await file.text()};}
   case 'mediaInfo':{
    const entry=await mediaEntry(args.id);if(!entry)return null;
    try{await readFile(entry.id);}catch{return null;}
    if(args.withVideoInfo&&entry.kind==='video'&&!entry.info){entry.info=await probeVideo(await readFile(entry.id)).catch(()=>null);if(entry.stored==='opfs'&&entry.info)await put('media',entry.id,entry).catch(()=>{});}
    return {...entry,url:null};
   }
   case 'listMedia':return [...await values('media').catch(()=>[]),...sessionOnly.values()].map(entry=>({...entry,url:null}));
   case 'deleteMedia':{if(!MEDIA_ID.test(args.id||''))throw Error('Invalid media id');files.delete(args.id);sessionOnly.delete(args.id);await removeStored(args.id);await remove('media',args.id);return true;}
   case 'readRange':{const file=await readFile(args.id),offset=Math.max(0,Number(args.offset)||0),bytes=new Uint8Array(await file.slice(offset,offset+Math.min(32*1024*1024,Math.max(0,Number(args.length)||0))).arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));return btoa(binary);}
   case 'readText':{const key=dataKey(args.path);if(key.startsWith('layouts/'))await seedLayouts();const record=await get('data',key);return record?record.text:null;}
   case 'writeText':{const key=dataKey(args.path);if(typeof args.text!=='string')throw Error('Invalid text');await put('data',key,{text:args.text,mtime:Date.now()});return true;}
   case 'listText':{
    const dir=dataKey(args.dir);if(dir.includes('/'))throw Error('Invalid data folder');if(dir==='layouts')await seedLayouts();
    const prefix=dir+'/',list=[];for(const key of await keys('data')){if(typeof key!=='string'||!key.startsWith(prefix)||key.slice(prefix.length).includes('/'))continue;const record=await get('data',key);if(record)list.push({name:key.slice(prefix.length),size:new Blob([record.text]).size,mtime:record.mtime||0});}
    return list;
   }
   case 'deleteText':{const key=dataKey(args.path),record=await get('data',key);if(!record)return true;await put('data','.deleted/'+Date.now()+'-'+key.replace('/','-'),record);await remove('data',key);return true;}
   case 'setZoom':return setZoom(args.value);
   case 'appInfo':{let build='';try{build=(await (await fetch('build.txt')).text()).trim();}catch{}let usage=null,quota=null;try{const estimate=await navigator.storage?.estimate?.();usage=estimate?.usage??null;quota=estimate?.quota??null;}catch{}return {build,web:true,standalone:standalone(),usage,quota};}
   case 'checkUpdate':return checkUpdate();
   case 'importWeb':throw Error(say('網頁版請用「檢查更新」。','Use Check for updates in the web app.'));
   case 'cancelExport':return true;
   case 'shareExport':throw Error(say('iPad 版沒有影片匯出。','Video export is not available on iPad.'));
   default:throw Error('Unknown native command: '+cmd);
  }
 }
 perform.web=true;
 perform.readFile=readFile;
 perform.objectURL=async id=>URL.createObjectURL(await readFile(id));
 perform.importFile=importFile;
 perform.probeVideo=probeVideo;
 window.trackFusionNativeImpl=perform;
})();
