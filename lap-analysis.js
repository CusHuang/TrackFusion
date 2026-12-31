'use strict';
function cleanRaceChronoMarkers(value){const out={};if(!value||typeof value!=='object')return out;for(const key of ['start','finish']){const p=value[key];if(p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180&&(p.lat!==0||p.lon!==0))out[key]={lat:p.lat,lon:p.lon,...(Number.isFinite(p.bearing)?{bearing:p.bearing}:{})};}return out;}
function readRaceSessionMetadata(rows){
 const value=name=>String(rows.find(r=>String(r[0]).trim().toLowerCase()===name)?.[1]||'').trim();
 return {trackName:value('track name'),sessionType:value('session type'),title:value('session title')};
}
function lapDistance(a,b){const r=Math.PI/180,x=(b.lon-a.lon)*r*Math.cos((a.lat+b.lat)/2*r),y=(b.lat-a.lat)*r;return Math.hypot(x,y)*6371000;}
function analyzeSessionLaps(s){
 const column=s.headers.findIndex(h=>/^(lap\s*#|lap number|lap_number|lap)$/i.test(h)),fragment=s.headers.findIndex(h=>/^(fragment id|fragment_id|session fragment(?: #)?)$/i.test(h));
 const invalid=s.headers.findIndex(h=>/^(?:lap invalid|invalid lap|lap_invalid)$/i.test(h)),valid=s.headers.findIndex(h=>/^(?:lap valid|valid lap|lap_valid)$/i.test(h));
 const laps=[];let group=null,previous=null;
 for(let n=0;column>=0&&n<s.points.length;n++){
  const p=s.points[n],raw=String(p.row[column]??'').trim(),number=Number(raw),frag=fragment>=0?String(p.row[fragment]):'0',key=frag+':'+raw,positive=raw!==''&&Number.isInteger(number)&&number>0;
  if(!positive||!group||group.key!==key){
   if(group){const continuous=group.fragment===frag&&p.t-group.end<=3;group.gap=group.gap||p.t-group.end>3;if(continuous){group.end=p.t;group.endIndex=n;}group.finished=continuous&&((positive&&number===group.number+1)||raw==='');group=null;}
   if(positive){group={id:key+':'+p.t,key,number,fragment:frag,start:p.t,end:p.t,startIndex:n,endIndex:n,began:!!previous&&previous.fragment===frag&&previous.key!==key&&p.t-previous.time<=3,finished:false,invalid:false,gap:false};laps.push(group);}
  }
  if(group){if(previous&&p.t-previous.time>3)group.gap=true;if(invalid>=0&&/^(1|true|yes)$/i.test(p.row[invalid]||''))group.invalid=true;if(valid>=0&&/^(0|false|no)$/i.test(p.row[valid]||''))group.invalid=true;group.end=p.t;group.endIndex=n;}
  previous={time:p.t,key:positive?key:'',fragment:frag};
 }
 for(const lap of laps){lap.duration=lap.end-lap.start;lap.complete=lap.began&&lap.finished&&!lap.invalid&&!lap.gap&&lap.duration>=5;lap.status=lap.invalid?'invalid':lap.gap?'gap':lap.complete?'complete':'partial';}
 const lat=s.map.lat,lon=s.map.lon,coordinate=p=>{if(!p||lat==null||lon==null||p.row[lat]===''||p.row[lon]==='')return null;const a=Number(p.row[lat]),b=Number(p.row[lon]);return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a)<=90&&Math.abs(b)<=180&&(a!==0||b!==0)?{lat:a,lon:b}:null;};
 const closed=[];
 for(const lap of laps.filter(l=>l.complete)){
  const first=coordinate(s.points[lap.startIndex]),last=coordinate(s.points[lap.endIndex]);if(!first||!last||lapDistance(first,last)>80)continue;
  let radius=0,length=0,prev=first,stamp=-Infinity;
  for(let n=lap.startIndex;n<=lap.endIndex;n++){const p=s.points[n];if(p.t-stamp<1)continue;stamp=p.t;const c=coordinate(p);if(!c)continue;radius=Math.max(radius,lapDistance(first,c));const d=lapDistance(prev,c);if(d<200)length+=d;prev=c;}
  if(radius>40&&length>200)closed.push({...lap,anchor:first});
 }
 const named=String(s.csvMetadata?.trackName||'').trim(),explicit=/circuit|race track|race circuit|賽車場|封閉賽道/i.test(s.csvMetadata?.sessionType||'');
 const circuit=closed.length>=2||!!(explicit&&named&&laps.filter(l=>l.complete).length>=2);
 const anchor=closed[0]?.anchor,trackName=named||(anchor?'GPS '+anchor.lat.toFixed(3)+', '+anchor.lon.toFixed(3):'Circuit');
 const trackKey=circuit?(named?'named:'+named.normalize('NFKC').toLowerCase().replace(/\s+/g,' '):'gps:'+anchor.lat.toFixed(3)+','+anchor.lon.toFixed(3))+(anchor?'@'+anchor.lat.toFixed(2)+','+anchor.lon.toFixed(2):''):null;
 const complete=laps.filter(l=>l.complete),best=circuit?complete.reduce((best,lap)=>!best||lap.duration<best.duration?lap:best,null):null;
 return {laps,circuit,trackName,trackKey,best};
}
function cleanCircuitRecord(value){
 if(!value||typeof value.trackKey!=='string'||!value.trackKey||value.trackKey.length>300||typeof value.trackName!=='string'||value.trackName.length>160||!Number.isFinite(value.bestLapSeconds)||value.bestLapSeconds<5||value.bestLapSeconds>7200||!Number.isInteger(value.lapNumber)||value.lapNumber<1)return null;
 return {trackKey:value.trackKey,trackName:value.trackName,bestLapSeconds:value.bestLapSeconds,lapNumber:value.lapNumber,name:String(value.name||'CSV').slice(0,180),source:'circuit-csv'};
}
function chooseCircuitRecord(previous,incoming){const next=cleanCircuitRecord(incoming),old=cleanCircuitRecord(previous);if(!next)throw Error('Invalid circuit best lap');return old&&old.trackKey===next.trackKey&&old.bestLapSeconds<=next.bestLapSeconds?old:next;}
if(typeof module!=='undefined')module.exports={readRaceSessionMetadata,analyzeSessionLaps,cleanCircuitRecord,chooseCircuitRecord};
