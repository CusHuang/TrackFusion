'use strict';
// Reopen the last A/B video and CSV / RCZ on launch. File paths stay in the main process (preferences.json); this
// side only reports which approved video id / telemetry token each view currently uses and asks main to reopen them.
(function(){
 if(new URLSearchParams(location.search).get('render')==='export'||!window.apexDesktop?.lastSession)return;
 let restoring=true,timer=0;const saved=['',''];
 function state(i){
  const s=sessions[i],shared=!!s.sharedVideoCloneId||i===1&&s.points.length&&s.points===sessions[0].points;
  return {video:s.url&&s.nativeId&&!s.sharedVideoCloneId?s.nativeId:null,telemetry:!shared&&s.points.length&&s.inputToken?.points===s.points?s.inputToken.token:null};
 }
 async function save(){
  for(let i=0;i<2;i++){const value=state(i),key=JSON.stringify(value);if(key===saved[i])continue;saved[i]=key;try{await apexDesktop.rememberInputs(i,value);}catch{saved[i]='';}}
 }
 function schedule(){if(restoring)return;clearTimeout(timer);timer=setTimeout(save,500);}
 const sourcesBeforeMemory=sources;sources=function(...args){const result=sourcesBeforeMemory(...args);schedule();return result;};
 window.addEventListener('pagehide',()=>{if(!restoring)save();});
 async function restore(){
  try{await window.trackFusionLayoutMemory?.ready;}catch{}
  let last=null;try{last=await apexDesktop.lastSession();}catch{}
  const inputs=last?.inputs||[];
  if(inputs.some(item=>item?.video||item?.telemetry)){
   const en=typeof uiLanguage!=='undefined'&&uiLanguage==='en';
   // B's video element only exists in dual view.
   if((inputs[1]?.video||inputs[1]?.telemetry)&&!dual)setMode(true);
   for(let i=0;i<2;i++){
    const item=inputs[i];if(!item)continue;
    if(item.video&&!sessions[i].url)await importDesktopVideo(i,null,{lastSessionSource:i});
    if(item.telemetry&&!sessions[i].points.length){
     try{const data=await apexDesktop.openLastInput(i,'telemetry');if(data)await importTelemetryInput(i,data);}
     catch(error){msg((en?'Could not reopen last data: ':'無法開啟上次的數據：')+error.message);}
    }
   }
   msg(en?'Reopened the last session.':'已開啟上次的素材。');
  }
  restoring=false;
  // Record what actually loaded; a missing file is forgotten instead of failing again next launch.
  saved[0]=saved[1]='';save();
 }
 window.trackFusionSessionMemory={ready:restore().catch(error=>{restoring=false;msg('載入上次素材失敗：'+error.message);})};
})();
