'use strict';
// v0.1.155: show 讀取中 / 對齊中 directly on each preview screen, so users do not
// think the upload failed or alignment is unavailable while work runs in the background.
(function(){
 const importing=[0,0],alignStart=[0,0],lastStatus=[null,null],flash=[null,null];
 function wrap(name,sourceOf){const before=window[name];if(typeof before!=='function')return;window[name]=async function(...args){const i=sourceOf(args);if(i===0||i===1)importing[i]++;try{return await before.apply(this,args);}finally{if(i===0||i===1)importing[i]=Math.max(0,importing[i]-1);}};}
 function install(){
  wrap('importDroppedFiles',a=>Number(a[1])||0);
  wrap('importTelemetryInput',a=>Number(a[0])||0);
  wrap('importDesktopVideo',a=>Number(a[0])||0);
  setInterval(update,250);
 }
 function statusFor(i){
  const s=sessions[i];if(!s)return null;const st=s.autoAlignment?.status||null,now=performance.now();
  if(st!==lastStatus[i]){
   if(st==='working')alignStart[i]=now;
   else if(lastStatus[i]==='working'){
    if(st==='success'){const r=s.autoAlignment.result,partial=r?.cameraTimeEstimated||r?.imuRefinement?.status==='not-applied';flash[i]={kind:partial?'partial':'done',text:(r?.cameraTimeEstimated?'已依相機時間初步對齊':partial?'已完成 GPS 粗對':'已自動對齊')+' · CSV '+(typeof signedTime==='function'?signedTime(s.offset):''),until:now+3000};}
    else if(st==='failed')flash[i]={kind:'failed',text:'無法自動對齊，請進入對齊模式手動調整',until:now+5000};
   }
   lastStatus[i]=st;
  }
  if(st==='working')return {kind:'busy',text:'正在對齊影片與數據… '+Math.floor((now-alignStart[i])/1000)+'s'};
  if(importing[i])return {kind:'busy',text:'正在讀取檔案…'};
  if(flash[i]&&flash[i].until>now)return flash[i];
  flash[i]=null;return null;
 }
 function update(){
  const screens=document.querySelectorAll('#screens .screen');
  screens.forEach((screen,i)=>{
   const state=statusFor(i);let el=screen.querySelector(':scope>.busy-status');
   if(!state){if(el)el.remove();return;}
   if(!el){el=document.createElement('div');el.className='busy-status';el.setAttribute('role','status');el.setAttribute('aria-live','polite');el.innerHTML='<i></i><span></span>';screen.append(el);}
   if(el.dataset.kind!==state.kind)el.dataset.kind=state.kind;
   const span=el.querySelector('span');if(span.textContent!==state.text)span.textContent=state.text;
  });
  if(!screens.length)for(let i=0;i<2;i++)statusFor(i);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(install,0),{once:true});else setTimeout(install,0);
})();
