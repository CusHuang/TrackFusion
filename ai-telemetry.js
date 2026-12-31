'use strict';
(()=>{
 const identities=new WeakMap();let nextId=0;
 function datasetId(s){if(!identities.has(s.points))identities.set(s.points,'csv-'+(++nextId));return identities.get(s.points);}
 function manifest(){return sessions.map((s,source)=>({source,datasetId:datasetId(s),name:s.csvName||null,rawRows:s.rows.length,indexedRows:s.points.length,start:s.points[0]?.t??null,end:s.points.at(-1)?.t??null,columns:s.headers.length,offset:s.offset,videoRange:typeof videoDataBounds==='function'?videoDataBounds(s):null,laps:(s.lapAnalysis?.laps||[]).slice(0,200).map(l=>({id:l.id,number:l.number,start:l.start,end:l.end,duration:l.duration,complete:l.complete,invalid:l.invalid})),scope:'All loaded CSV/RCZ indexed rows, including outside the video range. Original units and duplicate source columns preserved.'}));}
 async function query(q){
  if(!q||!['catalog','stats','rows','bins','events'].includes(q.type)||![0,1].includes(q.source))throw Error('Invalid CSV query');
  const s=sessions[q.source],points=s.points,id=datasetId(s);if(q.datasetId!==id)throw Error('CSV changed; ask again with the current dataset');
  const catalog=s.headers.map((header,index)=>({index,header,unit:s.units[index]||'',metric:identifyMetric(header),group:identifyGroup(header)}));
  const offset=q.offset??0,limit=q.limit??100;if(!Number.isInteger(offset)||offset<0||offset>10000000||!Number.isInteger(limit)||limit<1||limit>200)throw Error('Invalid query pagination');
  if(q.type==='catalog')return{source:q.source,datasetId:id,total:catalog.length,columns:catalog.slice(offset,offset+limit),nextOffset:offset+limit<catalog.length?offset+limit:null};
  if(!Array.isArray(q.channels)||!q.channels.length||q.channels.length>8||q.channels.some(i=>!Number.isInteger(i)||i<0||i>=s.headers.length))throw Error('Choose 1..8 existing channel indices');
  let start=q.start??points[0]?.t??0,end=q.end??points.at(-1)?.t??0;
  if(q.lapId!==undefined){const lap=s.lapAnalysis?.laps.find(l=>l.id===q.lapId);if(!lap)throw Error('Unknown CSV lap');start=lap.start;end=lap.end;}
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)throw Error('Invalid CSV time range');
  const bins=q.bins??60;if(q.type==='bins'&&(!Number.isInteger(bins)||bins<1||bins>200))throw Error('Invalid bin count');
  const conditions=q.conditions||[];if(q.type==='events'&&(!Array.isArray(conditions)||!conditions.length||conditions.length>4||conditions.some(c=>!q.channels.includes(c.channel)||!['gt','gte','lt','lte'].includes(c.op)||!Number.isFinite(c.value))))throw Error('Invalid event conditions');
  const stats=()=>q.channels.map(()=>({count:0,mean:0,m2:0,min:null,max:null,minTime:null,maxTime:null})),summary=stats(),buckets=q.type==='bins'?Array.from({length:bins},stats):null,rows=[],events=[];let count=0,matched=0,active=null,previous=null;
  const update=(acc,values,time)=>values.forEach((v,i)=>{if(v===null)return;const a=acc[i];a.count++;const d=v-a.mean;a.mean+=d/a.count;a.m2+=d*(v-a.mean);if(a.min===null||v<a.min){a.min=v;a.minTime=time;}if(a.max===null||v>a.max){a.max=v;a.maxTime=time;}});
  const close=()=>{if(active){if(events.length>=offset&&events.length<offset+limit)rows.push(active);events.push(null);active=null;}};
  for(let i=0;i<points.length;i++){
   const point=points[i];if(point.t<start)continue;if(point.t>end||(q.lapId!==undefined&&point.t===end))break;
   if(i%20000===0){await new Promise(r=>setTimeout(r,0));if(sessions[q.source]!==s||s.points!==points)throw Error('CSV changed during analysis');}
   const values=q.channels.map(c=>{const v=point.row[c];return v===''||v==null||!Number.isFinite(Number(v))?null:Number(v);});
   count++;if(q.type==='stats')update(summary,values,point.t);
   if(buckets)update(buckets[Math.min(bins-1,Math.floor((point.t-start)/Math.max(end-start,.000001)*bins))],values,point.t);
   if(q.type==='rows'&&count>offset&&rows.length<limit)rows.push([point.t,...values]);
   if(q.type==='events'){
    const ok=conditions.every(c=>{const v=values[q.channels.indexOf(c.channel)];return v!==null&&(c.op==='gt'?v>c.value:c.op==='gte'?v>=c.value:c.op==='lt'?v<c.value:v<=c.value);});
    if(previous!==null&&point.t-previous>.5)close();
    if(ok){matched++;if(!active)active={start:point.t,end:point.t,samples:0};active.end=point.t;active.samples++;}else close();previous=point.t;
   }
  }
  close();if(sessions[q.source]!==s||s.points!==points)throw Error('CSV changed during analysis');
  const finish=acc=>acc.map(a=>({count:a.count,mean:a.count?a.mean:null,stddev:a.count?Math.sqrt(a.m2/a.count):null,min:a.min,max:a.max,minTime:a.minTime,maxTime:a.maxTime}));
  const result={source:q.source,datasetId:id,type:q.type,start,end,endInclusive:q.lapId===undefined,rowsScanned:count,channels:q.channels.map(i=>catalog[i]),units:'Original CSV units; mean/stddev are sample-weighted, not time-weighted.'};
  if(q.type==='stats')result.statistics=finish(summary);
  if(buckets)result.bins=buckets.map((a,i)=>({start:start+(end-start)*i/bins,end:start+(end-start)*(i+1)/bins,statistics:finish(a)}));
  if(q.type==='rows')Object.assign(result,{rows,nextOffset:offset+rows.length<count?offset+rows.length:null});
  if(q.type==='events')Object.assign(result,{events:rows,totalEvents:events.length,matchedSamples:matched,gapSplitSeconds:.5,nextOffset:offset+rows.length<events.length?offset+rows.length:null});
  return result;
 }
 window.trackFusionTelemetry={manifest,query};
})();
