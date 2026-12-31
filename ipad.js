'use strict';
// iPad-only UI adaptations (Playground and web builds), loaded after every app script: touch gestures for the GPS
// maps, page zoom, and a media manager for the copies imported into the app's storage.
(function(){
 const ipad=window.trackFusionIPad;if(!ipad||ipad.isExportRender)return;
 const en=()=>typeof uiLanguage!=='undefined'&&uiLanguage==='en',say=(zh,english)=>en()?english:zh;
 const MAPS='.dual-map-svg,#sector-map-preview svg';
 // ---- pinch (Safari gesture events) -> the maps' existing wheel zoom around the pinch centre ----------------------
 let pinch=null;
 document.addEventListener('gesturestart',event=>{const svg=event.target?.closest?.(MAPS);event.preventDefault();pinch=svg?{svg,scale:1}:null;},{passive:false});
 document.addEventListener('gesturechange',event=>{event.preventDefault();if(!pinch||!event.scale)return;const ratio=event.scale/pinch.scale;pinch.scale=event.scale;if(Math.abs(Math.log(ratio))<1e-4)return;
  pinch.svg.dispatchEvent(new WheelEvent('wheel',{deltaY:-Math.log(ratio)/.0015,deltaMode:0,clientX:event.clientX,clientY:event.clientY,bubbles:true,cancelable:true}));},{passive:false});
 document.addEventListener('gestureend',event=>{event.preventDefault();pinch=null;},{passive:false});
 // ---- double tap on a map = double click (reset zoom) -------------------------------------------------------------
 let lastTap=null;
 document.addEventListener('pointerup',event=>{
  if(event.pointerType!=='touch')return;const svg=event.target?.closest?.(MAPS);if(!svg){lastTap=null;return;}
  const now=performance.now();
  if(lastTap&&lastTap.svg===svg&&now-lastTap.at<320&&Math.hypot(event.clientX-lastTap.x,event.clientY-lastTap.y)<24){lastTap=null;svg.dispatchEvent(new MouseEvent('dblclick',{clientX:event.clientX,clientY:event.clientY,bubbles:true,cancelable:true}));}
  else lastTap={svg,at:now,x:event.clientX,y:event.clientY};
 },true);
 // ---- header tools: page zoom + media storage ---------------------------------------------------------------------
 const header=document.querySelector('header');if(!header)return;
 const tools=document.createElement('div');tools.className='ipad-tools';
 const zoom=document.createElement('select');zoom.className='ipad-zoom';zoom.title='Zoom';
 for(const value of [.7,.75,.8,.85,.9,1])zoom.append(new Option(Math.round(value*100)+'%',String(value)));
 const defaultZoom=()=>{const w=Math.max(screen.width,screen.height);return w>=1366?'0.9':w>=1180?'0.8':'0.75';};
 let savedZoom=null;try{savedZoom=localStorage.getItem('trackfusion.ipad-zoom');}catch{}
 zoom.value=[...zoom.options].some(o=>o.value===savedZoom)?savedZoom:defaultZoom();
 const applyZoom=()=>ipad.native('setZoom',{value:Number(zoom.value)}).then(()=>{window.dispatchEvent(new Event('resize'));}).catch(()=>{});
 zoom.onchange=()=>{try{localStorage.setItem('trackfusion.ipad-zoom',zoom.value);}catch{}applyZoom();};applyZoom();
 const media=document.createElement('button');media.type='button';media.className='ipad-media-button';
 tools.append(zoom,media);header.append(tools);
 const dialog=document.createElement('dialog');dialog.id='ipad-media-dialog';document.body.append(dialog);
 const size=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GB':n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
 function inUse(id){return typeof sessions!=='undefined'&&sessions.some(s=>{const asset=ipad.assets.get(s.nativeId);return asset?.mediaId===id||s.inputToken?.token===id;});}
 async function render(){
  dialog.replaceChildren();const head=document.createElement('div');head.className='ipad-media-head';const title=document.createElement('b');title.textContent=say('iPad 素材儲存空間','iPad media storage');const close=document.createElement('button');close.type='button';close.textContent=say('關閉','Close');close.onclick=()=>dialog.close();
  // Updates. Playground build: pick a newer unzipped TrackFusionWeb folder (Swift copies it in and reloads).
  // Web app: ask the service worker for a newer deployment.
  const update=document.createElement('button');update.type='button';
  if(ipad.web){update.textContent=say('檢查更新','Check for updates');update.onclick=async()=>{update.disabled=true;update.textContent=say('檢查中…','Checking…');try{const result=await ipad.native('checkUpdate');if(result==='latest')alert(say('已經是最新版本。','TrackFusion is up to date.'));else if(result==='offline')alert(say('沒有網路，無法檢查更新。','No connection: cannot check for updates.'));else if(result==='unsupported')alert(say('這個瀏覽器不支援離線更新，請重新整理頁面。','This browser cannot update offline copies; reload the page.'));}catch(error){alert(error.message);}finally{update.disabled=false;update.textContent=say('檢查更新','Check for updates');}};}
  else{update.textContent=say('更新 TrackFusion 網頁包','Update TrackFusion web package');update.onclick=()=>{dialog.close();ipad.native('importWeb').catch(error=>alert(error.message));};}
  const buttons=document.createElement('div');buttons.className='ipad-media-buttons';buttons.append(update,close);head.append(title,buttons);dialog.append(head);
  ipad.native('appInfo').then(info=>{if(!info?.build&&!Number.isFinite(info?.usage))return;const b=document.createElement('p');b.className='ipad-media-note';b.textContent=(info.build?say('網頁版本：','Web build: ')+info.build:'')+(Number.isFinite(info.usage)?(info.build?' · ':'')+say('已用空間 ','Storage used ')+size(info.usage)+(Number.isFinite(info.quota)&&info.quota>0?' / '+size(info.quota):''):'');head.after(b);}).catch(()=>{});
  const note=document.createElement('p');note.className='ipad-media-note';note.textContent=ipad.web?say('匯入的影片與數據會複製一份到 TrackFusion 的儲存空間（會佔用 iPad 空間），之後重新開啟也能接著用。刪除這裡的副本不會刪掉「檔案」App 裡的原檔。','Imported videos and data are copied into TrackFusion storage (this uses iPad space) so they survive reopening. Deleting a copy here does not delete the original in Files.'):say('匯入的影片與數據會複製到 TrackFusion 的空間（同一個 iPad 上通常不額外佔空間）。刪除這裡的副本不會刪掉「檔案」App 裡的原檔。','Imported videos and data are copied into TrackFusion storage (usually without extra space on the same iPad). Deleting a copy here does not delete the original in Files.');dialog.append(note);
  let entries=[];try{entries=await ipad.native('listMedia')||[];}catch(error){note.textContent=error.message;}
  entries.sort((a,b)=>(b.created||0)-(a.created||0));
  const total=document.createElement('p');total.className='ipad-media-total';total.textContent=say('共 ','Total ')+entries.length+say(' 個檔案 · ',' files · ')+size(entries.reduce((n,e)=>n+(e.size||0),0));dialog.append(total);
  const list=document.createElement('div');list.className='ipad-media-list';dialog.append(list);
  for(const entry of entries){
   const row=document.createElement('div');row.className='ipad-media-row';const name=document.createElement('span');name.dataset.literal='';name.textContent=entry.name;const meta=document.createElement('small');meta.textContent=(entry.kind==='video'?say('影片','Video'):say('數據','Data'))+' · '+size(entry.size||0)+(entry.created?' · '+new Date(entry.created).toLocaleString():'')+(entry.stored==='session'?say(' · 僅本次（沒有存進儲存空間）',' · this session only (not stored)'):'');
   const remove=document.createElement('button');remove.type='button';const used=inUse(entry.id);remove.textContent=used?say('使用中','In use'):say('刪除','Delete');remove.disabled=used;
   remove.onclick=async()=>{if(!confirm(say('刪除這個副本？','Delete this copy?')+'\n'+entry.name))return;remove.disabled=true;try{await ipad.native('deleteMedia',{id:entry.id});row.remove();render();}catch(error){remove.disabled=false;alert(error.message);}};
   const text=document.createElement('div');text.append(name,meta);row.append(text,remove);list.append(row);
  }
  if(!entries.length){const empty=document.createElement('p');empty.textContent=say('目前沒有匯入的素材。','No imported media.');list.append(empty);}
 }
 media.onclick=()=>{dialog.showModal();render();};
 // ---- copy progress while Swift copies a picked file into app storage (SD card / USB drives can take a while) ----
 const copyBox=document.createElement('div');copyBox.id='ipad-copy-progress';copyBox.hidden=true;copyBox.innerHTML='<span></span><progress max="100" value="0"></progress>';document.body.append(copyBox);
 ipad.on('copy',data=>{if(!data||data.done){copyBox.hidden=true;return;}copyBox.hidden=false;copyBox.querySelector('span').textContent=say('正在複製到 TrackFusion：','Copying into TrackFusion: ')+(data.name||'')+(Number.isFinite(data.percent)?' '+Math.round(data.percent)+'%':'');const bar=copyBox.querySelector('progress');if(Number.isFinite(data.percent))bar.value=data.percent;else bar.removeAttribute('value');});
 // Write only on a real change: i18n.js re-sets <html lang> on text mutations, so an unconditional write loops.
 const label=()=>{const text=say('素材','Media');if(media.textContent!==text)media.textContent=text;};label();
 new MutationObserver(label).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
})();
