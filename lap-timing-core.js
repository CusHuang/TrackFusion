'use strict';
const timingTraceCache=new WeakMap(),timingGeometryCache=new WeakMap(),timingStateCache=new WeakMap();
function timingCoordinate(s,p){if(!p||s.map.lat==null||s.map.lon==null)return null;const a=p.row[s.map.lat],b=p.row[s.map.lon];if(a==null||b==null||a===''||b==='')return null;const lat=Number(a),lon=Number(b);return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180&&(lat!==0||lon!==0)?{lat,lon}:null;}
function timingLapTrace(s,lap){
 let cache=timingTraceCache.get(s.points);if(!cache){cache=new Map();timingTraceCache.set(s.points,cache);}if(cache.has(lap.id))return cache.get(lap.id);
 const points=[];let last=-Infinity;for(let n=lap.startIndex;n<=lap.endIndex;n++){const p=s.points[n];if(!p||p.t<lap.start||p.t>lap.end||p.t-last<.09&&n!==lap.endIndex)continue;const coordinate=timingCoordinate(s,p);if(!coordinate)continue;points.push({t:p.t-lap.start,...coordinate});last=p.t;}
 const trace=points.length>=2?{version:1,points}:null;cache.set(lap.id,trace);return trace;
}
function timingGeometry(trace){
 if(!trace?.points||trace.points.length<2)return null;if(timingGeometryCache.has(trace))return timingGeometryCache.get(trace);
 const origin=trace.points[0],scale=Math.cos(origin.lat*Math.PI/180),factor=6371000*Math.PI/180;let distance=0;
 const points=trace.points.map((p,i)=>{const previous=trace.points[i-1];if(previous){const length=Math.hypot((p.lon-previous.lon)*scale,p.lat-previous.lat)*factor;if(length<200&&p.t-previous.t<=2)distance+=length;}return {...p,x:(p.lon-origin.lon)*scale*factor,y:(p.lat-origin.lat)*factor,distance};});
 const result={points,origin,scale,factor,distance};timingGeometryCache.set(trace,result);return result;
}
function timingTraceAt(geometry,t){
 if(!geometry)return null;const points=geometry.points;if(t<points[0].t-.15||t>points.at(-1).t+.15)return null;
 let lo=0,hi=points.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(points[mid].t<=t)lo=mid;else hi=mid-1;}
 const a=points[lo],b=points[Math.min(lo+1,points.length-1)];if(b.t-a.t>2)return null;const ratio=b.t===a.t?0:Math.max(0,Math.min(1,(t-a.t)/(b.t-a.t)));
 return {lat:a.lat+(b.lat-a.lat)*ratio,lon:a.lon+(b.lon-a.lon)*ratio,distance:a.distance+(b.distance-a.distance)*ratio};
}
function sameTimingTrack(a,b){const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');return !a||!b||normalize(a)===normalize(b);}
function timingPositionDelta(current,reference,elapsed,duration){
 const route=timingGeometry(reference.trace),live=timingGeometry(current);if(!route||!live)return {delta:null,reason:!route?'missing-reference-gps':'missing-current-gps'};
 const q=timingTraceAt(live,elapsed);if(!q)return {delta:null,reason:'gps-gap'};
 const meters=(a,b)=>Math.hypot((a.lon-b.lon)*route.scale,a.lat-b.lat)*route.factor;
 if(meters(live.points[0],route.points[0])>80)return {delta:null,reason:'different-start'};
 if(elapsed<.001&&meters(q,route.points[0])<=35)return {delta:0,reason:null};
 if(Math.abs(elapsed-duration)<.001&&meters(q,route.points.at(-1))<=35)return {delta:elapsed-reference.bestLapSeconds,reason:null};
 const before=timingTraceAt(live,Math.max(live.points[0].t,elapsed-.5)),after=timingTraceAt(live,Math.min(live.points.at(-1).t,elapsed+.5));
 const dx=before&&after?(after.lon-before.lon)*route.scale*route.factor:0,dy=before&&after?(after.lat-before.lat)*route.factor:0,motion=Math.hypot(dx,dy),x=(q.lon-route.origin.lon)*route.scale*route.factor,y=(q.lat-route.origin.lat)*route.factor;
 const candidates=[];
 for(let n=1;n<route.points.length;n++){
  const a=route.points[n-1],b=route.points[n],vx=b.x-a.x,vy=b.y-a.y,length2=vx*vx+vy*vy;if(length2<.0025||b.t-a.t>2||b.t<=a.t||length2>40000)continue;
  const ratio=Math.max(0,Math.min(1,((x-a.x)*vx+(y-a.y)*vy)/length2)),distance=Math.hypot(x-a.x-vx*ratio,y-a.y-vy*ratio),arc=a.distance+(b.distance-a.distance)*ratio,progress=Math.abs(arc-q.distance);if(distance>35||progress>Math.max(150,route.distance*.05))continue;
  const direction=motion>=2?(dx*vx+dy*vy)/motion/Math.sqrt(length2):1;if(direction<-.1)continue;
  candidates.push({t:a.t+(b.t-a.t)*ratio,distance,score:distance+Math.min(progress,200)*.025+(1-direction)*3});
 }
 candidates.sort((a,b)=>a.score-b.score);const best=candidates[0];if(!best)return {delta:null,reason:'gps-mismatch'};
 if(candidates.some(c=>Math.abs(c.t-best.t)>5&&Math.abs(c.score-best.score)<1.5&&c.distance<best.distance+3))return {delta:null,reason:'ambiguous-position'};
 return {delta:elapsed-best.t,reason:null,distance:best.distance,referenceTime:best.t};
}
function lapTimingState(s,at){
 const scope=typeof availableVideoLaps==='function'?availableVideoLaps(s):s.lapAnalysis?.laps||[],previous=timingStateCache.get(s),selected=s.playbackLapId||null,reference=s.referenceLap||null;if(previous&&previous.at===at&&previous.points===s.points&&previous.reference===reference&&previous.selected===selected&&previous.analysis===s.lapAnalysis&&previous.scope===scope)return previous.result;
 const laps=scope,chosen=laps.find(l=>l.id===selected),current=chosen&&at>=chosen.start&&at<=chosen.end?chosen:laps.find(l=>at>=l.start&&at<l.end)||null,finished=laps.filter(l=>l.complete&&l.end<=at+.0000001),last=finished.at(-1)||null;
 const fastest=list=>list.reduce((best,lap)=>!best||lap.duration<best.duration?lap:best,null),bestFinished=fastest(finished),imported=reference&&Number.isFinite(reference.bestLapSeconds)&&reference.bestLapSeconds>0?reference:null;
 const bestSeconds=imported?.bestLapSeconds??bestFinished?.duration??null,prior=current?fastest(laps.filter(l=>l.complete&&l.end<=current.start+.0000001)):null,elapsed=current?Math.max(0,Math.min(current.duration,at-current.start)):null;
 let comparison=imported||(prior?{bestLapSeconds:prior.duration,trace:timingLapTrace(s,prior)}:null),result={bestSeconds,elapsed,current,previous:last,delta:null,reason:comparison?'outside-lap':'no-reference',reference:comparison};
 if(current&&comparison){
  if(!current.began)result.reason='partial-start';
  else if(imported&&!sameTimingTrack(s.csvMetadata?.trackName,imported.trackName))result.reason='different-track';
  else Object.assign(result,timingPositionDelta(timingLapTrace(s,current),comparison,elapsed,current.duration));
 }
 timingStateCache.set(s,{at,points:s.points,reference,selected,analysis:s.lapAnalysis,scope,result});return result;
}
if(typeof module!=='undefined')module.exports={lapTimingState,timingLapTrace,timingPositionDelta,timingGeometry,timingTraceAt};
