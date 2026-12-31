'use strict';
const autoImportDepth=[0,0],autoGeneration=[0,0],autoManualRevision=[0,0],autoAttempts=[null,null],autoJobs=[null,null];
let applyingAutoAlignment=false;
function alignmentMethodLabel(result){return result.cameraTimeEstimated?'相機時間對齊（未校正）':result.imuValidated?(result.imuRefinement?.status==='applied'?'GPS 粗對 → IMU 細對':'IMU 對齊'):result.gpsValidated?(result.imuRefinement?.status==='not-applied'?'GPS 粗對':'GPS 對齊'):'尚未對齊';}
function alignmentCSVPoints(s){
 const first=s.points[0];if(!first)return [];
 const column=s.headers.findIndex((header,index)=>{
  if(!/^(timestamp|time)(?:\s|$)/i.test(header))return false;
  return s.points.slice(0,10).some(p=>{const n=timeValue(p.row[index]);return Number.isFinite(n)&&n>=946684800&&n<=7258118400000;});
 });
 if(column<0)return [];
 const step=Math.max(.1,s.duration/18000),output=[];let last=-Infinity;
 for(let i=0;i<s.points.length;i++){
  const p=s.points[i];if(p.t-last<step-.0001&&i!==s.points.length-1)continue;
  let utc=timeValue(p.row[column]);if(utc>1e11)utc/=1000;
  if(!Number.isFinite(utc)||utc<946684800||utc>7258118400)continue;
  output.push({t:p.t,utc,lat:num(s,p,'lat'),lon:num(s,p,'lon')});last=p.t;
 }
 return output;
}
const alignmentIMUInputCache=new WeakMap();
function alignmentCSVIMU(s){
 if(alignmentIMUInputCache.has(s.points))return alignmentIMUInputCache.get(s.points);
 const groups=Object.keys(channelGroups),available=channelRegistry(s);let axes=null;
 for(const group of ['acc','gps',...groups.filter(g=>!['acc','gps','video','reference'].includes(g))]){const picks=['X','Y','Z'].map(axis=>available.find(c=>c.group===group&&new RegExp('^'+axis+'[ -](?:acceleration|accel|acc)\\b','i').test(c.header)));if(picks.every(Boolean)){axes=picks;break;}}
 if(!axes){alignmentIMUInputCache.set(s.points,[]);return [];}
 const fragment=s.headers.findIndex(h=>/^(session fragment|fragment)(?: #| id)?$/i.test(h)),result=new Map(),covered=s.timelineRanges?.reduce((sum,r)=>sum+r.end-r.start,0)||s.duration,step=Math.max(.1,covered/60000);
 const flush=g=>{if(g.count){g.samples.push(g.time/g.count,...g.sum.map(v=>v/g.count));g.count=0;g.time=0;g.sum=[0,0,0];}};
 // Average each source-time bucket instead of picking a single high-frequency
 // sample: naive decimation aliases vehicle vibration into the motion signal.
 for(const p of s.points){const key=fragment>=0?String(p.row[fragment]):'0';let g=result.get(key);if(!g){if(result.size>=64)return [];g={fragment:key,samples:[],last:-Infinity,bin:null,count:0,time:0,sum:[0,0,0]};result.set(key,g);}const values=axes.map(c=>p.row[c.index]===''?NaN:Number(p.row[c.index]));if(!values.every(Number.isFinite))continue;const bin=Math.floor((p.t+1e-7)/step);if(g.bin!==bin||p.t-g.last>.3)flush(g);g.bin=bin;g.count++;g.time+=p.t;for(let k=0;k<3;k++)g.sum[k]+=values[k];g.last=p.t;}
 const samples=[];for(const g of result.values()){flush(g);if(g.samples.length>=120)samples.push({fragment:g.fragment,samples:g.samples});}alignmentIMUInputCache.set(s.points,samples);return samples;
}
function autoAlignmentReason(reason){return ({'invalid-camera-time':'相機時間格式或時區不明，請手動對齊。','unsupported-camera-timeline':'影片時間軸不適合相機時間備援，請手動對齊。','missing-video-acceleration':'影片的 IMU 欄位為空，無可用加速度；請手動對齊或使用帶 IMU 的原始影片。','imu-outside-gps-window':'IMU 最佳位置接近 GPS 細對範圍邊緣，未套用細對。','invalid-imu-window':'IMU 細對範圍無效，已保留原本偏移。','missing-csv-imu':'CSV 沒有可用的三軸加速度，請進入對齊模式手動調整。','missing-video-imu':'影片沒有可讀取的 IMU，請進入對齊模式手動調整。','unsupported-imu-model':'此相機的 IMU 格式尚未支援。','low-imu-confidence':'IMU 波形相似度不足，已保留原本偏移。','ambiguous-imu-match':'IMU 找到多個相似區段，已保留原本偏移，請手動確認。','unstable-imu-match':'IMU 前中後段結果不一致，已保留原本偏移。','insufficient-imu-motion':'IMU 需要至少約一分鐘且有足夠動作變化。','insufficient-imu-data':'影片 IMU 資料不足。','invalid-imu-data':'IMU 資料無法比對，已保留原本偏移。','imu-analysis-timeout':'IMU 比對逾時，已保留原本偏移。','missing-video-time':'影片沒有可用的拍攝時間。','missing-csv-gps':'CSV 沒有可用的 GPS 座標。','missing-csv-time':'CSV 沒有可用的絕對時間，請手動對齊。','missing-video-gps':'影片沒有可用的 GPS 時間資料，請手動對齊。','missing-anchor':'影片缺少 GPS 與播放時間的對照，請手動對齊。','invalid-video-gps':'影片 GPS 資料無法解析，請手動對齊。','retimed-video':'此影片的播放速度與記錄時間不同，請手動對齊。','no-time-overlap':'影片與 CSV 沒有時間重疊，請確認檔案。','insufficient-motion':'可比對的移動資料不足，請手動對齊。','insufficient-gps-overlap':'GPS 重疊資料不足，請手動對齊。','gps-mismatch':'GPS 軌跡不吻合，請確認檔案。','low-gps-confidence':'GPS 比對不夠穩定，已保留原本偏移，請手動確認。','discontinuous-csv-time':'CSV 時間軸不連續，請手動對齊。','offset-outside-range':'對齊結果超出可用範圍，請手動對齊。'})[reason]||'未能自動對齊，已保留原本偏移。';}
function renderAutoAlignmentCards(){
 $$('.source').forEach((card,i)=>{
  let section=card.querySelector('.auto-alignment-card');if(!section){section=document.createElement('section');section.className='auto-alignment-card';const csv=card.querySelector('[data-csv]')?.parentElement.nextElementSibling;if(csv)csv.after(section);else card.append(section);}
  const s=sessions[i],state=s.autoAlignment,ready=!!s.nativeId&&s.points.length>0,busy=state?.status==='working';
  const title=busy?'正在自動對齊…':state?.status==='success'?(state.result.cameraTimeEstimated?'已依相機時間初步對齊':state.result.imuRefinement?.status==='not-applied'?'僅完成 GPS 粗對':'已自動對齊'):state?.status==='manual'?'已手動調整':state?.status==='failed'?'需手動對齊':'自動對齊';
  section.dataset.state=state?.status==='success'&&(state.result.cameraTimeEstimated||state.result.imuRefinement?.status==='not-applied')?'partial':state?.status||'waiting';
  let detail=state?.status==='failed'?autoAlignmentReason(state.reason):state?.status==='manual'?'保留目前的手動偏移。':'匯入影片與 CSV / RCZ 後自動比對。';
  if(state?.status==='success')detail=alignmentMethodLabel(state.result)+' · CSV '+signedTime(s.offset);
  section.innerHTML=`<div><b>${title}</b><button type="button" data-auto-align="${i}" ${!ready||busy?'disabled':''}>重新自動對齊</button></div><small>${esc(detail)}</small>${state?.status==='success'&&state.result.gpsValidated&&(!state.result.imuValidated||state.result.chosenMethod==='position')&&state.result.chosenMethod!=='time'?`<small>GPS 比對時間殘差（95%）：約 ${state.result.estimatedGPSTimingP95Seconds.toFixed(2)}s；畫面可再微調。</small>`:''}`;
  section.querySelector('button').onclick=()=>tryAutoAlignment(i,true);if(state?.status==='success'&&state.result.imuValidated&&!['time','position'].includes(state.result.chosenMethod)){const info=document.createElement('small');info.textContent='IMU 波形相關 r = '+state.result.correlation.toFixed(3)+' · 分段偏移變動 '+state.result.estimatedIMUTimingSpreadSeconds.toFixed(2)+'s';section.append(info);if(state.result.imuRefinement?.status==='applied'){const refinement=document.createElement('small');refinement.textContent='IMU 細對修正：'+(state.result.refinementSeconds>=0?'+':'')+state.result.refinementSeconds.toFixed(3)+'s';section.append(refinement);}}if(state?.status==='success'&&state.result.gpsValidated&&state.result.imuRefinement?.status==='not-applied'){const note=document.createElement('small');note.textContent='IMU 細對未完成：'+autoAlignmentReason(state.result.imuRefinement.reason);note.title=note.textContent;section.append(note);}
 });
 renderAlignmentMethodRows();
}
function renderAlignmentMethodRows(){for(const row of $$('.alignment-source')){const i=Number(row.dataset.laneSource),s=sessions[i],busy=s.autoAlignment?.status==='working',ready=!!s.nativeId&&s.points.length>0;let group=row.querySelector('.alignment-method-row');if(!group){group=document.createElement('div');group.className='alignment-method-row';row.querySelector('.alignment-fine').append(group);}group.innerHTML='<button type="button">重新自動對齊</button><small></small>';group.querySelector('button').disabled=!ready||busy;group.querySelector('button').onclick=()=>tryAutoAlignment(i,true);group.querySelector('small').textContent=busy?'正在自動對齊…':s.autoAlignment?.status==='success'?alignmentMethodLabel(s.autoAlignment.result):s.autoAlignment?.status==='failed'?autoAlignmentReason(s.autoAlignment.reason):'';}}
const timelinesBeforeAlignmentMethods=renderTimelines;renderTimelines=function(){timelinesBeforeAlignmentMethods();renderAlignmentMethodRows();};
async function tryAutoAlignment(i,force=false,method='auto'){
 const s=sessions[i];if(autoImportDepth[i]||!s.nativeId||!s.url||!s.points.length||!window.apexDesktop?.autoAlign)return null;
 const previous=autoAttempts[i];if(!force&&previous?.id===s.nativeId&&previous.points===s.points)return autoJobs[i];
 
 const id=s.nativeId,points=s.points,generation=autoGeneration[i],manual=autoManualRevision[i],token={id,points};autoAttempts[i]=token;
 const samples=alignmentCSVPoints(s);
  s.autoAlignment={status:'working',token};renderAutoAlignmentCards();
 const task=(async()=>{
  let result;try{result=await apexDesktop.autoAlign({videoId:id,csvPoints:samples,imuGroups:alignmentCSVIMU(s),method,source:i});}catch{result={ok:false,reason:'invalid-input'};}
  if(s.nativeId!==id||s.points!==points||autoGeneration[i]!==generation||autoAttempts[i]!==token){if(s.autoAlignment?.token===token){s.autoAlignment={status:'failed',reason:'data-changed'};renderAutoAlignmentCards();}return null;}
  if(autoManualRevision[i]!==manual){s.autoAlignment={status:'manual'};renderAutoAlignmentCards();return null;}
  if(result?.ok&&!result.gpsValidated&&!result.imuValidated&&!(result.method==='camera-time'&&result.cameraTimeEstimated===true))result={ok:false,reason:'low-imu-confidence'};
  if(!result?.ok){s.autoAlignment={status:'failed',reason:result?.reason};renderAutoAlignmentCards();msg(autoAlignmentReason(result?.reason));return result;}
  const bounds=allowedOffset(s);
  if(!Number.isFinite(result.offset)||result.offset<bounds.min||result.offset>bounds.max){s.autoAlignment={status:'failed',reason:'offset-outside-range'};renderAutoAlignmentCards();return null;}
  applyingAutoAlignment=true;try{setOffset(i,result.offset);}finally{applyingAutoAlignment=false;}
  s.alignmentMethod=result.cameraTimeEstimated?'camera-time':result.imuValidated?'imu':'position';s.autoAlignment={status:'success',result};renderAutoAlignmentCards();msg((result.cameraTimeEstimated?'已依相機時間初步對齊（未校正）':'已自動對齊')+' · '+(i?'B':'A')+' · CSV '+signedTime(s.offset));return result;
 })();
 autoJobs[i]=task;try{return await task;}finally{if(autoJobs[i]===task)autoJobs[i]=null;}
}
function newAutoAlignmentInput(i){autoGeneration[i]++;autoAttempts[i]=null;sessions[i].autoAlignment=null;renderAutoAlignmentCards();}
const sourcesBeforeAutoAlignment=sources;sources=function(){sourcesBeforeAutoAlignment();renderAutoAlignmentCards();};
const offsetBeforeAutoAlignment=setOffset;setOffset=function(i,value,...rest){const changed=Number.isFinite(value)&&Math.abs(sessions[i].offset-value)>.00001;if(changed&&!applyingAutoAlignment){autoManualRevision[i]++;}const result=offsetBeforeAutoAlignment(i,value,...rest);if(changed&&!applyingAutoAlignment&&sessions[i].autoAlignment?.status==='success'){sessions[i].autoAlignment={status:'manual'};renderAutoAlignmentCards();}return result;};
const csvBeforeAutoAlignment=loadCSV;loadCSV=async function(i,file){const before=sessions[i].points;await csvBeforeAutoAlignment(i,file);if(sessions[i].points!==before&&sessions[i].points.length){if(typeof detachSharedVideoClone==='function')detachSharedVideoClone(i);newAutoAlignmentInput(i);await tryAutoAlignment(i);}};
const videoBeforeAutoAlignment=importDesktopVideo;importDesktopVideo=async function(i,...args){const before=sessions[i].nativeId;await videoBeforeAutoAlignment(i,...args);if(sessions[i].nativeId&&sessions[i].nativeId!==before&&sessions[i].url){newAutoAlignmentInput(i);await tryAutoAlignment(i);}};
const dropBeforeAutoAlignment=importDroppedFiles;importDroppedFiles=async function(files,i,...options){autoImportDepth[i]++;try{await dropBeforeAutoAlignment(files,i,...options);}finally{autoImportDepth[i]--;if(!autoImportDepth[i])await tryAutoAlignment(i);}};
renderAutoAlignmentCards();
