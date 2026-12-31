'use strict';
// Spatial correspondence uses the timing HUD's direction, gap and ambiguity guards.
function buildTrackSectors(a,b,cuts){
 const ga=timingGeometry(a),gb=timingGeometry(b);
 if(!ga||!gb||ga.distance<20||gb.distance<20)return {error:'gps'};
 const duration=a.points.at(-1).t,other=b.points.at(-1).t;
 const boundaries=cuts.map(f=>{
  const distance=ga.distance*f;let n=1;
  while(n<ga.points.length-1&&ga.points[n].distance<distance)n++;
  const p=ga.points[n-1],q=ga.points[n],r=q.distance>p.distance?(distance-p.distance)/(q.distance-p.distance):0;
  const at=p.t+(q.t-p.t)*Math.max(0,Math.min(1,r));
  const match=timingPositionDelta(a,{trace:b,bestLapSeconds:other},at,duration);
  return {distance,at,bt:match.delta===null?null:at-match.delta};
 });
 const rows=boundaries.slice(1).map((end,i)=>{
  const start=boundaries[i],valid=start.bt!==null&&end.bt!==null&&end.bt>start.bt;
  // Do not bridge a GPS outage inside a sector, even if both boundaries match.
  const continuous=(trace,from,to)=>trace.points.every((p,n)=>!n||p.t<from||trace.points[n-1].t>to||p.t-trace.points[n-1].t<=2);
  let ok=valid&&continuous(a,start.at,end.at)&&continuous(b,start.bt,end.bt);
  // Boundary coincidence alone is insufficient (crossings, shortcuts, other tracks).
  if(ok){let previous=start.bt;for(let step=1;step<8;step++){
   const at=start.at+(end.at-start.at)*step/8;
   const matched=timingPositionDelta(a,{trace:b,bestLapSeconds:other},at,duration);
   const bt=matched.delta===null?null:at-matched.delta;
   if(bt===null||bt<previous||bt>end.bt+.05){ok=false;break;}previous=bt;
  }}
  return {start,end,a:end.at-start.at,b:ok?end.bt-start.bt:null,delta:ok?(end.at-start.at)-(end.bt-start.bt):null};
 });
 return {ga,gb,rows,boundaries};
}
function trackRacePositions(ga,gb,elapsed){
 const at=geometry=>elapsed<0?null:timingTraceAt(geometry,Math.min(elapsed,geometry.points.at(-1).t));
 return {a:at(ga),b:at(gb)};
}
function trackSectorDelta(a,b,row,elapsed){
 if(!row||row.b===null||row.delta===null||!Number.isFinite(elapsed)||elapsed<row.start.at-.000001)return null;
 if(elapsed>=row.end.at-.000001)return row.delta;
 if(Math.abs(elapsed-row.start.at)<.000001)return 0;
 const cumulative=trackPositionDelta(a,b,elapsed,'a');
 if(cumulative===null)return null;
 const bt=elapsed-cumulative;if(bt<row.start.bt-.05||bt>row.end.bt+.05)return null;
 return (elapsed-row.start.at)-(bt-row.start.bt);
}
function trackSpeedAt(geometry,at){
 if(!geometry||!Number.isFinite(at)||at<geometry.points[0].t||at>geometry.points.at(-1).t)return null;
 const from=Math.max(geometry.points[0].t,at-.35),to=Math.min(geometry.points.at(-1).t,at+.35);
 const a=timingTraceAt(geometry,from),b=timingTraceAt(geometry,to);if(!a||!b||to-from<.05)return null;
 // Do not compute a speed across an outage or a rejected coordinate jump.
 for(let n=1;n<geometry.points.length;n++){const p=geometry.points[n-1],q=geometry.points[n];if(q.t<from||p.t>to)continue;if(q.t-p.t>2||Math.hypot(q.x-p.x,q.y-p.y)>200)return null;}
 const speed=(b.distance-a.distance)/(to-from)*3.6;return Number.isFinite(speed)&&speed>=0&&speed<=450?speed:null;
}
function trackSpeedPair(a,b,at){
 const ga=timingGeometry(a),gb=timingGeometry(b);if(!ga||!gb)return {a:null,b:null,at,bt:null};
 const match=timingPositionDelta(a,{trace:b,bestLapSeconds:b.points.at(-1).t},at,a.points.at(-1).t),bt=match.delta===null?null:at-match.delta;
 return {a:trackSpeedAt(ga,at),b:bt===null?null:trackSpeedAt(gb,bt),at,bt};
}
function trackPositionDelta(a,b,elapsed,source='a'){
 if(!a?.points?.length||!b?.points?.length||!Number.isFinite(elapsed)||elapsed<0)return null;
 const current=source==='b'?b:a,reference=source==='b'?a:b,duration=current.points.at(-1).t,at=Math.min(elapsed,duration);
 const result=timingPositionDelta(current,{trace:reference,bestLapSeconds:reference.points.at(-1).t},at,duration);
 return result.delta===null?null:result.delta*(source==='b'?-1:1);
}
function trackMapTime(geometry,screen,point,previous){
 const candidates=[];for(let n=1;n<screen.length;n++){
  const a=screen[n-1],b=screen[n],p=geometry.points[n-1],q=geometry.points[n];if(q.t-p.t>2||q.t<=p.t||Math.hypot(q.x-p.x,q.y-p.y)>200)continue;
  const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;if(length<.0001)continue;
  const ratio=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/length));
  candidates.push({t:p.t+(q.t-p.t)*ratio,d:Math.hypot(point.x-a.x-dx*ratio,point.y-a.y-dy*ratio)});
 }if(!candidates.length)return null;const nearest=candidates.reduce((minimum,p)=>Math.min(minimum,p.d),Infinity);return candidates.filter(p=>p.d<=nearest+1).sort((a,b)=>Math.abs(a.t-previous)-Math.abs(b.t-previous)||a.d-b.d)[0].t;
}
function trackDefaultPins(geometry){
 if(!geometry||geometry.distance<20)return [];
 const points=geometry.points,start=points[0].t,duration=points.at(-1).t-start,count=Math.min(1200,Math.max(20,Math.ceil(duration*4))),samples=[];
 for(let n=0;n<=count;n++){const at=start+duration*n/count,speed=trackSpeedAt(geometry,at),p=timingTraceAt(geometry,at);if(speed!==null&&p)samples.push({at,speed,distance:p.distance,lat:p.lat,lon:p.lon});}
 if(!samples.length)return [];
 const high=[...samples].sort((a,b)=>b.speed-a.speed),low=[...samples].sort((a,b)=>a.speed-b.speed),range=high[0].speed-low[0].speed,picks=[];
 const separated=p=>picks.every(q=>{const arc=Math.abs(p.distance-q.distance),spatial=Math.hypot((p.lon-q.lon)*geometry.scale,p.lat-q.lat)*geometry.factor;return Math.min(arc,geometry.distance-arc)>=Math.max(20,geometry.distance*.045)&&spatial>=20;});
 const local=(p,kind)=>{const neighbours=samples.filter(q=>Math.abs(q.at-p.at)<=1.5&&q!==p);return neighbours.length&&neighbours.every(q=>kind==='high'?q.speed<=p.speed:q.speed>=p.speed)&&neighbours.some(q=>Math.abs(q.speed-p.speed)>=1.5);};
 function add(p,kind){if(separated(p))picks.push({...p,kind,fraction:p.distance/geometry.distance});}
 add(high[0],'high');
 if(range>=3){for(const p of high){if(picks.length>=3)break;if(local(p,'high'))add(p,'high');}add(low[0],'low');for(const p of low){if(picks.length>=6)break;if(local(p,'low'))add(p,'low');}}
 return picks;
}
// Turn numbering: Lihpao full 23-turn layout, cross-checked with the official map
// and the Racing Charger 2024 layout (which also explicitly marks T5).
// https://www.lihpaoracing.com.tw/tw/gokart/infomation
// https://img.racingcharger.tw/wp-content/uploads/2024bk/2024050810423433.jpg
// Geographic landmarks are approximate map locations, not surveyed apexes.
function lihpaoTurnMarkers(geometry,track){
 if(!geometry||!/lihpao|麗寶/i.test(track||'')||geometry.distance<2800||geometry.distance>4100)return [];
 const anchors=[[1,24.3171437,120.6842472],[2,24.3178243,120.6832593],[3,24.3181008,120.681471],[4,24.3169653,120.6805512],[5,24.3180348,120.6804332],[6,24.3186648,120.6813173],[7,24.318501,120.682217],[8,24.3195362,120.6833107],[9,24.3195638,120.6840198],[10,24.3203158,120.685226],[11,24.3212305,120.6881855],[12,24.3208527,120.6887338],[13,24.3207275,120.6893223],[14,24.3199453,120.6900278],[15,24.3189105,120.6903785],[16,24.3183728,120.6907332],[17,24.3180625,120.6875412],[18,24.3188482,120.6878047],[19,24.3188062,120.6885185],[20,24.3187183,120.6892213],[21,24.3195428,120.6895223],[22,24.3197703,120.6891037],[23,24.3203312,120.6885923]];
 const markers=[];
 for(const [number,lat,lon]of anchors){
  const x=(lon-geometry.origin.lon)*geometry.scale*geometry.factor,y=(lat-geometry.origin.lat)*geometry.factor;let best=null;
  for(let n=1;n<geometry.points.length;n++){
   const a=geometry.points[n-1],b=geometry.points[n],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;if(b.t<=a.t||b.t-a.t>2||len<.001||len>40000)continue;
   const ratio=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/len)),distance=Math.hypot(x-a.x-dx*ratio,y-a.y-dy*ratio);
   if(!best||distance<best.error){const at=a.t+(b.t-a.t)*ratio;best={number,label:'T'+number,at,error:distance,...timingTraceAt(geometry,at)};}
  }
  if(!best||best.error>35)return [];markers.push(best);
 }
 // Require one forward lap through all landmarks, rejecting reverse/short routes.
 let travel=0;for(let i=0;i<markers.length;i++){const delta=(markers[(i+1)%markers.length].distance-markers[i].distance+geometry.distance)%geometry.distance;if(delta<10)return [];travel+=delta;}
 return Math.abs(travel-geometry.distance)<geometry.distance*.05?markers:[];
}
// Lihpao 8-sector split (user, v0.1.147): the seven inner boundaries of the user's sector map
// (main straight, before T3, after T5, top straight, T14, T16–T17 straight, T19–T20), fitted to a
// 2026-12-23 timed lap (median 2.3 m). Sector 1 starts and sector 8 ends at the lap's own line.
function lihpaoSectorCuts(geometry,track){
 if(!geometry||!/lihpao|麗寶/i.test(track||'')||geometry.distance<2800||geometry.distance>4100)return null;
 const anchors=[[24.3178918,120.6854307],[24.3180826,120.6821705],[24.3184096,120.6807093],[24.3209494,120.6871702],[24.319684,120.6900172],[24.3181125,120.6883788],[24.318756,120.6887151]];
 const cuts=[0];
 for(const [lat,lon]of anchors){
  const x=(lon-geometry.origin.lon)*geometry.scale*geometry.factor,y=(lat-geometry.origin.lat)*geometry.factor;let best=null;
  for(let n=1;n<geometry.points.length;n++){
   const a=geometry.points[n-1],b=geometry.points[n],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;if(b.t<=a.t||b.t-a.t>2||len<.001||len>40000)continue;
   const ratio=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/len)),error=Math.hypot(x-a.x-dx*ratio,y-a.y-dy*ratio);
   if(!best||error<best.error)best={error,at:a.t+(b.t-a.t)*ratio};
  }
  const point=best&&best.error<=35?timingTraceAt(geometry,best.at):null;if(!point)return null;
  // Forward order only: a reverse or short route cannot produce eight sectors.
  const fraction=point.distance/geometry.distance;if(fraction<=cuts.at(-1)+.02||fraction>=.98)return null;cuts.push(fraction);
 }
 cuts.push(1);return cuts;
}
// Turns inside each sector, e.g. "T1–T2"; empty when the track has no turn landmarks.
function lihpaoSectorTurns(geometry,track,boundaries){
 const markers=lihpaoTurnMarkers(geometry,track);if(!markers.length||!boundaries?.length)return [];
 return boundaries.slice(1).map((end,i)=>{const inside=markers.filter(m=>m.distance>=boundaries[i].distance&&m.distance<end.distance).map(m=>m.number);return inside.length?'T'+inside[0]+(inside.length>1?'–T'+inside.at(-1):''):'';});
}
if(typeof module!=='undefined')module.exports={buildTrackSectors,trackRacePositions,trackSpeedAt,trackSpeedPair,trackPositionDelta,trackSectorDelta,trackMapTime,trackDefaultPins,lihpaoTurnMarkers,lihpaoSectorCuts,lihpaoSectorTurns};

if(typeof document!=='undefined')(()=>{
 const panel=document.createElement('details');panel.id='track-sectors';panel.open=false;panel.dataset.literal='';
 panel.hidden=true;
 panel.innerHTML='<summary></summary><div class="sector-controls"><label class="sector-b"></label><label class="sector-count"></label><button type="button" class="sector-reset"></button></div><p class="sector-status" role="status"></p><div class="sector-body"><svg viewBox="0 0 720 420" role="img"></svg><div class="sector-results"></div></div>';
 telemetryPanel.after(panel);
 const mapPreview=document.createElement('section');mapPreview.id='sector-map-preview';mapPreview.dataset.literal='';mapPreview.hidden=true;
 mapPreview.innerHTML='<div class="sector-map-heading"><strong></strong><span class="sector-race-legend"></span></div>';
 const mapSVG=panel.querySelector('svg');mapPreview.append(mapSVG);$('#screens').before(mapPreview);
 const mapTools=document.createElement('div');mapTools.className='sector-map-tools';mapTools.innerHTML='<select aria-label="Map click action"><option value="seek"></option><option value="sector"></option></select><button type="button"></button><small></small>';mapPreview.querySelector('.sector-map-heading').after(mapTools);
 // Per-corner brake / throttle-on points (v0.1.140): each checkbox marks that pedal event on the map, A and B separately.
 const pedalTools=document.createElement('div');pedalTools.className='sector-pedal-tools';
 pedalTools.innerHTML='<label><input type="checkbox" data-pedal-kind="brake"><i class="pedal-key pedal-key-brake"></i><span></span></label><label><input type="checkbox" data-pedal-kind="throttle"><i class="pedal-key pedal-key-throttle"></i><span></span></label><span class="pedal-sides"><label><input type="checkbox" data-pedal-side="a" checked><span>A</span></label><label><input type="checkbox" data-pedal-side="b" checked><span>B</span></label></span><small class="pedal-status" role="status"></small>';
 // Sits in the heading row's free space so the map keeps its height on 1040-px work areas.
 mapPreview.querySelector('.sector-map-heading strong').after(pedalTools);
 try{const saved=JSON.parse(localStorage.getItem('trackfusion.pedal-marks')||'null');if(saved)for(const input of pedalTools.querySelectorAll('input')){const key=input.dataset.pedalKind||input.dataset.pedalSide;if(typeof saved[key]==='boolean')input.checked=saved[key];}}catch{}
 const mapAction=mapTools.querySelector('select');let speedPins=[],pinKinds=[],pinOffsets=[];
 const selection=document.createElement('div');selection.className='sector-selection';selection.hidden=true;mapTools.after(selection);
 function drawSelection(){
  mapSVG.querySelector('.sector-selection-points')?.remove();if(!model?.project)return;
  const selected=cuts?.length===2?cuts:pending===null?[]:[pending];
  const group=document.createElementNS('http://www.w3.org/2000/svg','g');group.setAttribute('class','sector-selection-points');
  selected.forEach((fraction,i)=>{const boundary=buildTrackSectors(memo[0],memo[1],[fraction]).boundaries[0],point=timingTraceAt(model.ga,boundary.at);if(!point)return;const p=model.project(point);group.insertAdjacentHTML('beforeend',`<g class="sector-endpoint" data-endpoint="${i}" data-at="${boundary.at}" role="slider" aria-label="${i?'End B':'Start A'}"><circle cx="${p.x}" cy="${p.y}" r="14"/><text x="${p.x}" y="${p.y+4}" text-anchor="middle">${i?'B':'A'}</text></g>`);});mapSVG.append(group);
  const highlight=mapSVG.querySelector('.sector-highlight');if(highlight&&cuts){const points=model.ga.points.filter(p=>p.distance>=cuts[0]*model.ga.distance&&p.distance<=cuts[1]*model.ga.distance).map(model.project);highlight.setAttribute('d',points.map((p,i)=>(i?'L':'M')+p.x+','+p.y).join(' '));}
 }
 function applySelection(){
  if(!cuts||!memo)return;model=buildTrackSectors(memo[0],memo[1],cuts);const a=lapInput(0),b=pick.value==='lap'?lapInput(1):{name:sessions[1].referenceLap?.name};draw(a,b);syncSectorXY();
  const row=model.rows[0];selection.hidden=false;
  selection.textContent=L('所選起點 → 終點耗時','Selected start → end duration')+' · A '+row.a.toFixed(3)+'s · B '+(row.b===null?'—':row.b.toFixed(3)+'s')+' · '+L('區段 Δ A−B ','Segment Δ A−B ')+(row.delta===null?L('無可靠 GPS 匹配','No reliable GPS match'):(row.delta>=0?'+':'−')+Math.abs(row.delta).toFixed(3)+'s');
  if(row.b!==null){setComparisonRange(0,a.start+row.start.at,a.start+row.end.at,0);setComparisonRange(1,(pick.value==='lap'?lapInput(1).start:0)+row.start.bt,(pick.value==='lap'?lapInput(1).start:0)+row.end.bt,1);const scale=$('#xy-time-scale');if(scale){scale.value='max';scale.dispatchEvent(new Event('change'));}telemetryPanel.open=true;renderComparison();}
  else {comparisonState.viewMode='auto';xyDataCache=null;xyDisplayCache=null;renderComparison();}
  playing=false;sessions.forEach(s=>s.video?.pause());clearCSVAlignmentHold();seekFromLane(0,a.start+row.start.at+sessions[0].offset);updateMarker(a);requestComparisonPaint();
 }
 mapAction.onchange=()=>{pending=null;if(mapAction.value==='sector'){selection.hidden=false;selection.textContent=L('依序點選起點 A、終點 B；完成後可拖曳兩點調整。','Click start A, then end B; drag either point to adjust.');}else selection.hidden=true;drawSelection();};
 function resetSpeedPins(geometry){const pins=trackDefaultPins(geometry);speedPins=pins.map(pin=>pin.fraction);pinKinds=pins.map(pin=>pin.kind);pinOffsets=[];}
 const pick= document.createElement('select');pick.setAttribute('aria-label','B comparison source');panel.querySelector('.sector-b').append(pick);
 const count=document.createElement('select');count.setAttribute('aria-label','Sector count');for(const n of [3,4,6,8,10,12])count.add(new Option(String(n),String(n)));count.value='4';panel.querySelector('.sector-count').append(count);
 // Lihpao laps default to the fixed 8 sectors; a manual choice sticks until the track no longer offers them.
 const lihpaoOption=new Option('','lihpao');lihpaoOption.hidden=lihpaoOption.disabled=true;count.add(lihpaoOption,0);
 let countAuto=true,lihpaoMemo={trace:null,track:null,cuts:null};
 function lihpaoCutsFor(a){if(!a?.trace)return null;if(lihpaoMemo.trace!==a.trace||lihpaoMemo.track!==a.track)lihpaoMemo={trace:a.trace,track:a.track,cuts:lihpaoSectorCuts(timingGeometry(a.trace),a.track)};return lihpaoMemo.cuts;}
 let memo=null,cuts=null,pending=null,model=null,scheduled=false;
 const L=(zh,en)=>typeof uiLanguage!=='undefined'&&uiLanguage==='en'?en:zh;
 let sectorMode=false,previousXYOpen=null;
 const modeButton=document.createElement('button');modeButton.id='gps-sectors-mode';modeButton.type='button';modeButton.dataset.literal='';modeButton.setAttribute('aria-controls',panel.id);$('#dual').after(modeButton);
 function modeUI(){
  modeButton.textContent=L('單圈比較','Lap comparison');
  modeButton.classList.toggle('active',sectorMode);modeButton.setAttribute('aria-pressed',String(sectorMode));
  if(sectorMode){$('#single').classList.remove('active');$('#dual').classList.remove('active');}
  document.body.classList.toggle('gps-sector-mode',sectorMode);
  panel.hidden=!sectorMode||!!focusSnapshot||!!alignmentModeSnapshot;
  mapPreview.hidden=panel.hidden;
  telemetryPanel.hidden=!!focusSnapshot||!!alignmentModeSnapshot;
 }
 const oldSetMode=setMode;setMode=function(...args){sectorMode=false;if(previousXYOpen!==null){telemetryPanel.open=previousXYOpen;previousXYOpen=null;}const result=oldSetMode(...args);modeUI();syncSectorXY();queue();return result;};
 function selectCSVComparison(){if(!pick.querySelector('option[value="lap"]'))pick.add(new Option('B CSV','lap'));pick.value='lap';}
 const originalInstallReference=installReferenceLap;installReferenceLap=function(source,value){const result=originalInstallReference(source,value);if(source===1&&value){if(!pick.querySelector('option[value="rcz"]'))pick.add(new Option('B RCZ','rcz'));pick.value='rcz';independentComparison=true;sources();queue();}return result;};
 window.addEventListener('trackfusion-shared-gps',()=>{selectCSVComparison();modeButton.onclick();});
 modeButton.onclick=async()=>{
  const revision=comparisonModeRevision;
  if(alignmentModeSnapshot)toggleAlignmentMode(false);
  if(focusSnapshot)togglePreviewFocus(false);
  // Empty B can use another complete lap from A, including CSV-only sessions.
  const completeA=availableVideoLaps(sessions[0]).filter(lap=>lap.complete&&!lap.invalid);
  if(!sessions[1].url&&!sessions[1].points.length&&!sessions[1].referenceLap&&completeA.length>1&&sharedComparisonAvailable()){
   const shared=await useSharedComparison();if(comparisonModeRevision!==revision)return;if(shared)selectCSVComparison();
  }
  if(isSharedComparison()&&!sessions[1].referenceLap&&(!pick.value||pick.value==='rcz'))selectCSVComparison();
  if(!isSharedComparison())independentComparison=true;
  if(!dual)setMode(true);
  if(!sectorMode)previousXYOpen=telemetryPanel.open;
  sectorMode=true;telemetryPanel.open=true;modeUI();sources();queue();
  panelWorkspace.scrollTop=0;
 };
 function lapInput(source){const s=sessions[source],lap=playbackLap(s);if(!lap||!lap.complete||lap.invalid)return null;const clipped=clipVideoLap(s,lap);if(clipped.start!==lap.start||clipped.end!==lap.end)return null;return {trace:timingLapTrace(s,lap),start:lap.start,name:'Lap '+lap.number,track:s.csvMetadata?.trackName};}
 function notifyCorners(a,b){
  if(!window.trackFusionCorners)return;
  if(!a?.trace||!b?.trace||!model||model.error){window.trackFusionCorners.update(null);return;}
  window.trackFusionCorners.update({a:cornerInput(a,sessions[0]),b:cornerInput(b,pick.value==='lap'?sessions[1]:null)});
 }
 // Lap-relative speed/brake/throttle reader for corner analysis; without a session it reads the imported B RCZ reference.
 function cornerInput(data,s){if(!s)return {...data,session:null,hasSpeed:!!referenceChannel('speed'),value:(metric,at)=>referenceValue(referenceChannel(metric),at)};const bindings=Object.fromEntries(['speed','brake','throttle'].map(metric=>[metric,preferredChannel({metric},s)]));return {...data,session:s,hasSpeed:!!bindings.speed,value:(metric,at)=>{if(!bindings[metric]||at<0||at>data.trace.points.at(-1).t)return null;const absolute=data.start+at;return xyValue({metric},s,absolute,sample(s,absolute),bindings[metric]);}};}
 function refresh(){
  scheduled=false;modeUI();if(panel.hidden)return;
  if(!sessions[1].referenceLap&&sessions[1].points.length&&pick.value!=='lap')selectCSVComparison();
  const a=lapInput(0),b=pick.value==='lap'?lapInput(1):sessions[1].referenceLap?{trace:sessions[1].referenceLap.trace,start:0,name:sessions[1].referenceLap.name,track:sessions[1].referenceLap.trackName}:null;
  const lihpaoCuts=lihpaoCutsFor(a);lihpaoOption.hidden=lihpaoOption.disabled=!lihpaoCuts;
  if(!lihpaoCuts&&count.value==='lihpao')countAuto=true;
  if(countAuto)count.value=lihpaoCuts?'lihpao':'4';
  const language=L('zh','en'),key=[a?.trace,b?.trace,a?.start,b?.start,count.value,pick.value,a?.track,b?.track,language,Math.round(mapSVG.getBoundingClientRect().height),innerWidth>=1280];
  if(memo&&key.every((v,i)=>v===memo[i])){updateMarker(a);syncSectorXY();notifyCorners(a,b);return;}
  if(mapDrag)finishMapDrag(true);
  const inputsChanged=!memo||key.slice(0,8).some((v,i)=>v!==memo[i]),trackChanged=!memo||[0,1,2,3,5,6,7].some(i=>key[i]!==memo[i]);memo=key;
  if(inputsChanged){cuts=null;pending=null;selection.hidden=true;}if(trackChanged){speedPins=[];pinKinds=[];pinOffsets=[];mapZoom.z=1;mapZoom.cx=NaN;mapZoom.cy=NaN;}
  panel.querySelector('summary').textContent=L('單圈比較','Lap comparison');
  mapPreview.querySelector('strong').textContent=L('單圈比較','Lap comparison');
  mapPreview.querySelector('.sector-race-legend').textContent=L('● A 青色　● B 紫色 · 0:00 同步起跑 · A−B 同位置秒差：＋A 較慢／−A 較快','● A Cyan　● B Purple · Start at 0:00 · A−B at same position: + A slower / − A faster');
  mapAction.options[0].text=L('點地圖：跳至該位置時間','Click map: seek to this position');mapAction.options[1].text=L('點地圖：區段比較（起點 A／終點 B）','Click map: segment comparison (start A / end B)');
  mapTools.querySelector('button').textContent=L('重設高低速標記','Reset speed extrema');mapTools.querySelector('small').textContent=L('橘色高速、綠色低速；拖資訊框只調整擺放，拖標記點更換位置，點賽道跳時間。滾輪縮放，放大後拖曳空白處平移，雙擊還原。','Orange high speed, green low speed. Drag a box to arrange it; drag its dot to change position; click the track to seek. Wheel to zoom, drag empty space to pan, double-click to reset.');
  const pedalLabels=pedalTools.querySelectorAll('[data-pedal-kind]+i+span');pedalLabels[0].textContent=L('各彎煞車點 ▲','Brake points ▲');pedalLabels[1].textContent=L('各彎開油點 ●','Throttle-on points ●');
  pedalTools.querySelector('.pedal-sides').title=L('實心 A／空心 B','Filled A / hollow B');
  const label=panel.querySelector('.sector-b');if(label.firstChild!==pick)label.firstChild.remove();label.prepend(document.createTextNode(L('B 比較資料 ','B source ')));
  pick.replaceChildren(new Option(L('已匯入 B 最佳圈 RCZ','Imported B best-lap RCZ'),'rcz'),new Option(L('B 選定單圈 CSV','Selected B CSV lap'),'lap'));pick.value=key[5]||'rcz';
  const cl=panel.querySelector('.sector-count');if(cl.firstChild!==count)cl.firstChild.remove();cl.prepend(document.createTextNode(L('區段數 ','Sectors ')));
  lihpaoOption.text=L('麗寶 8 區','Lihpao 8 sectors');
  panel.querySelector('.sector-reset').textContent=count.value==='lihpao'?L('重設麗寶 8 區','Reset Lihpao 8 sectors'):L('重設等距區段','Reset equal-distance sectors');
  const status=panel.querySelector('.sector-status');
  let reason=!a?L('請先在 A 匯入 CSV / RCZ，並選擇完整有效單圈。','Import A CSV / RCZ and select a complete valid lap.'):!b?L('請在 B 匯入 CSV / RCZ 並選擇單圈，或匯入 B 最佳圈 RCZ。','Import B CSV / RCZ and select a lap, or import a B best-lap RCZ.'):!a.trace||!b.trace?L('缺少 GPS 軌跡：僅有總圈速的 RCZ 無法比較區段。','GPS trace missing: a lap-time-only RCZ cannot compare sectors.'):!sameTimingTrack(a.track,b.track)?L('兩份資料的賽道名稱不同，無法比較。','Track names differ; comparison unavailable.'):'';
  if(reason){model=null;selection.hidden=true;status.textContent=reason;mapSVG.replaceChildren();panel.querySelector('.sector-results').replaceChildren();syncSectorXY();notifyCorners(null,null);return;}
  model=buildTrackSectors(a.trace,b.trace,cuts||(count.value==='lihpao'&&lihpaoCuts?lihpaoCuts:Array.from({length:+count.value+1},(_,i)=>i/+count.value)));
  if(model.error){status.textContent=L('GPS 軌跡不足。','Insufficient GPS trace.');mapSVG.replaceChildren();panel.querySelector('.sector-results').replaceChildren();syncSectorXY();return;}
  status.textContent=L('青色 A · 紫色 B。依相同 GPS 位置比較；依序點地圖設定起點、終點。正差值表示 A 較慢。','Cyan A · Purple B. Compare matching GPS positions. Click the map to set start, then end. Positive delta means A is slower.');
  if(trackChanged||!speedPins.length)resetSpeedPins(model.ga);
  if(cuts?.length===2){applySelection();notifyCorners(a,b);return;}
  draw(a,b);updateMarker(a);syncSectorXY();notifyCorners(a,b);
 }
 function draw(a,b){
  const svg=mapSVG,{ga,gb}=model,origin=ga.origin,scale=ga.scale,factor=ga.factor;model.start=a.start;
  mapPreview.querySelector('.sector-race-legend').textContent=cuts?.length===2?L('● A 青色　● B 紫色 · 區段 Δ：起點歸零，終點為所選區段耗時差；＋A 較慢／−A 較快','● A Cyan　● B Purple · Segment Δ: zero at start, duration difference at end; + A slower / − A faster'):L('● A 青色　● B 紫色 · 0:00 同步起跑 · A−B 同位置秒差：＋A 較慢／−A 較快','● A Cyan　● B Purple · Start at 0:00 · A−B at same position: + A slower / − A faster');
  const xy=p=>({x:(p.lon-origin.lon)*scale*factor,y:-(p.lat-origin.lat)*factor});
  const ap=ga.points.map(xy),bp=gb.points.map(xy),all=[...ap,...bp];let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const p of all){minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);}
  const responsive=document.querySelector('link[href="desktop-density.css"]')&&innerWidth>=1280,mapHeight=responsive?Math.max(220,Math.round(svg.getBoundingClientRect().height*1.25)):420,mapWidth=responsive?Math.max(720,Math.round(svg.getBoundingClientRect().width*1.25)):720;model.mapHeight=mapHeight;model.mapWidth=mapWidth;svg.setAttribute('viewBox','0 0 '+mapWidth+' '+mapHeight);
  const k=Math.min((mapWidth-90)/Math.max(1,maxX-minX),(mapHeight-90)/Math.max(1,maxY-minY));
  // Wheel zoom spreads the track out while labels, pins and marks keep their drawn size (mapZoom, v0.1.141).
  if(mapZoom.z<=1||!Number.isFinite(mapZoom.cx)){mapZoom.z=1;mapZoom.cx=(minX+maxX)/2;mapZoom.cy=(minY+maxY)/2;}
  const z=mapZoom.z,cx=mapZoom.cx,cy=mapZoom.cy;model.zoomBase={k,minX,maxX,minY,maxY};lastDrawInputs={a,b};
  const project=p=>({x:mapWidth/2+(p.x-cx)*k*z,y:mapHeight/2+(p.y-cy)*k*z});
  model.project=p=>project(xy(p));model.ap=ap.map(project);
  const path=points=>points.map((p,i)=>(i?'L':'M')+p.x.toFixed(2)+','+p.y.toFixed(2)).join(' ');
  const continuousPath=(points,screen)=>points.map((p,i)=>(!i||p.t-points[i-1].t>2?'M':'L')+screen[i].x.toFixed(2)+','+screen[i].y.toFixed(2)).join(' ');
  svg.setAttribute('aria-label',L('A 與 B GPS 賽道地圖，點兩個位置選擇區段','A and B GPS track map; click two positions to select a sector'));
  svg.innerHTML=`<path class="sector-highlight"/><path class="sector-route-b" d="${continuousPath(gb.points,bp.map(project))}"/><path class="sector-route-a" d="${continuousPath(ga.points,model.ap)}"/>`;
  for(let i=0;i<model.boundaries.length;i++){
   if(i===model.boundaries.length-1&&model.boundaries[i].at>=ga.points.at(-1).t-.001&&model.boundaries[0].at===0)continue;
   const point=timingTraceAt(ga,model.boundaries[i].at);if(!point)continue;const p=model.project(point);
   svg.insertAdjacentHTML('beforeend',`<g><circle cx="${p.x}" cy="${p.y}" r="11" class="sector-boundary"/><text x="${p.x}" y="${p.y+4}" text-anchor="middle">${i+1}</text></g>`);
  }
  svg.insertAdjacentHTML('beforeend','<g class="sector-runner sector-runner-a" hidden><circle class="sector-live sector-live-a" r="9"/><text class="sector-runner-label">A</text></g><g class="sector-runner sector-runner-b" hidden><circle class="sector-live sector-live-b" r="5"/><text class="sector-runner-label">B</text></g>');
  svg.querySelector('.sector-runner-a').insertAdjacentHTML('beforeend','<line class="sector-delta-link"/><g class="sector-runner-delta" role="slider" tabindex="0"><rect width="136" height="24" rx="5"/><text x="7" y="16"></text></g>');
  const dragLabel=svg.querySelector('.sector-runner-delta');dragLabel.setAttribute('aria-label',L('拖曳沿賽道查看時間與同位置速度','Drag along the track to inspect time and same-position speeds'));dragLabel.setAttribute('aria-valuemin','0');dragLabel.setAttribute('aria-valuemax',String(ga.points.at(-1).t));
  dragLabel.onkeydown=event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();playing=false;seekFromLane(0,t+sessions[0].offset+(event.key==='ArrowLeft'?-1:1)*(event.shiftKey?1:.1));};
  drawTurnLabels(a.track);drawSpeedPins();if(a?.trace&&b?.trace)pedalInputs={a,b};drawPedalMarks();drawSelection();
  const result=panel.querySelector('.sector-results');result.innerHTML=`<small></small><table><thead><tr><th>${L('區段','Sector')}</th><th>A</th><th>B</th><th>${L('差距','Delta')}</th></tr></thead><tbody></tbody></table>`;
  result.querySelector('small').textContent='A '+a.name+' / B '+b.name;
  const turns=model.rows.length>1?lihpaoSectorTurns(ga,a.track,model.boundaries):[];
  const tbody=result.querySelector('tbody');model.rows.forEach((row,i)=>{
   const tr=document.createElement('tr'),delta=row.delta===null?null:Math.abs(row.delta)<.0005?0:row.delta;tr.innerHTML=`<td><button type="button">${i+1}</button>${turns.length?`<span class="sector-turns">${turns[i]||L('直線','Straight')}</span>`:''}</td><td>${format(row.a)}</td><td>${row.b===null?'—':format(row.b)}</td><td class="${delta===null?'':delta>0?'sector-slower':'sector-faster'}">${delta===null?L('無可靠匹配','No reliable match'):(delta>=0?'+':'−')+Math.abs(delta).toFixed(3)+'s'}</td>`;
   tr.querySelector('button').setAttribute('aria-label',L('播放 A 區段 ','Seek A sector ')+(i+1));
   tr.querySelector('button').onclick=()=>{const section=ga.points.filter(p=>p.t>=row.start.at&&p.t<=row.end.at).map(model.project);svg.querySelector('.sector-highlight').setAttribute('d',path(section));seekVideoFrame(a.start+row.start.at+sessions[0].offset);};tbody.append(tr);
  });
 }
 function drawTurnLabels(track){
  model.turnLabelBoxes=[];const markers=lihpaoTurnMarkers(model.ga,track);if(!markers.length)return;
  const group=document.createElementNS('http://www.w3.org/2000/svg','g');group.setAttribute('class','sector-turn-labels');
  for(const marker of markers){const p=model.project(marker);if(p.x<0||p.y<0||p.x>model.mapWidth||p.y>model.mapHeight)continue;const width=32,height=20,options=marker.number===11?[[12,12],[-44,12],[10,-25],[-42,-25]]:[[10,-25],[-42,-25],[10,8],[-42,8],[10,-48],[-42,31],[35,-10],[-67,-10]];
   const boxes=options.map(([dx,dy])=>({x:Math.max(2,Math.min(model.mapWidth-34,p.x+dx)),y:Math.max(2,Math.min(model.mapHeight-22,p.y+dy)),width,height})),box=boxes.find(b=>model.turnLabelBoxes.every(q=>b.x+b.width+3<q.x||b.x>q.x+q.width+3||b.y+b.height+3<q.y||b.y>q.y+q.height+3))||boxes[0];model.turnLabelBoxes.push(box);
   group.insertAdjacentHTML('beforeend',`<g class="sector-turn-label" data-turn="${marker.label}" data-at="${marker.at}" tabindex="0" role="button" aria-label="${marker.label}"><title>${marker.label} · ${L('彎號位置參考；點擊跳至此彎，非精測彎心','Approximate turn landmark; click to seek, not a surveyed apex')}</title><line x1="${p.x}" y1="${p.y}" x2="${box.x+width/2}" y2="${box.y+height/2}"/><circle cx="${p.x}" cy="${p.y}" r="2.5"/><rect x="${box.x}" y="${box.y}" width="${width}" height="${height}" rx="4"/><text x="${box.x+width/2}" y="${box.y+14}" text-anchor="middle">${marker.label}</text></g>`);
  }
  mapSVG.append(group);group.querySelectorAll('.sector-turn-label').forEach(label=>{const seek=event=>{if(mapAction.value==='sector'&&event.type==='click')return;event.preventDefault();event.stopPropagation();playing=false;sessions.forEach(s=>s.video?.pause());clearCSVAlignmentHold();seekFromLane(0,model.start+Number(label.dataset.at)+sessions[0].offset);updateMarker({start:model.start});requestComparisonPaint();};label.onclick=seek;label.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){seek(event);}};});
 }
 function drawSpeedPins(){
  mapSVG.querySelector('.sector-speed-pins')?.remove();if(!model?.project)return;
  const used=[],markup=[];
  for(const [pinIndex,fraction] of speedPins.entries()){
   const distance=model.ga.distance*fraction;let n=1;while(n<model.ga.points.length-1&&model.ga.points[n].distance<distance)n++;
   const p=model.ga.points[n-1],q=model.ga.points[n],ratio=q.distance>p.distance?(distance-p.distance)/(q.distance-p.distance):0,at=p.t+(q.t-p.t)*ratio,point=timingTraceAt(model.ga,at);if(!point)continue;
   const anchor=model.project(point),pair=trackSpeedPair(memo[0],memo[1],at),width=106,height=37;
   if(anchor.x<0||anchor.y<0||anchor.x>(model.mapWidth||720)||anchor.y>(model.mapHeight||420))continue;// zoomed out of view
   const options=[[12,-44],[-118,-44],[12,12],[-118,12],[12,-88],[-118,52]];
   const candidates=options.map(([dx,dy])=>({x:Math.max(4,Math.min((model.mapWidth||720)-110,anchor.x+dx)),y:Math.max(4,Math.min((model.mapHeight||420)-41,anchor.y+dy))}));
   const manual=pinOffsets[pinIndex],box=manual?{x:Math.max(4,Math.min((model.mapWidth||720)-110,anchor.x+manual.dx)),y:Math.max(4,Math.min((model.mapHeight||420)-41,anchor.y+manual.dy))}:candidates.find(c=>used.every(u=>c.x+width<u.x-3||c.x>u.x+width+3||c.y+height<u.y-3||c.y>u.y+height+3)&&(model.turnLabelBoxes||[]).every(u=>c.x+width<u.x-3||c.x>u.x+u.width+3||c.y+height<u.y-3||c.y>u.y+u.height+3))||candidates[0];used.push(box);
   const value=v=>v===null?'—':v.toFixed(0);
   const kind=pinKinds[pinIndex]||'manual',kindLabel=kind==='high'?L('高速','High'):kind==='low'?L('低速','Low'):L('自訂','Custom');
   markup.push(`<g class="sector-speed-pin" data-pin-index="${pinIndex}" data-kind="${kind}" data-at="${at}"><title>${kindLabel} · ${L('拖框框只移顯示位置；拖點更換測量位置','Drag box to arrange; drag dot to change measurement position')} · A ${value(pair.a)} / B ${value(pair.b)} km/h</title><line x1="${anchor.x}" y1="${anchor.y}" x2="${box.x+width/2}" y2="${box.y+height/2}"/><circle cx="${anchor.x}" cy="${anchor.y}" r="5"/><rect x="${box.x}" y="${box.y}" width="${width}" height="${height}" rx="5"/><text x="${box.x+7}" y="${box.y+14}"><tspan class="sector-speed-a">A ${value(pair.a)}</tspan><tspan x="${box.x+56}" class="sector-speed-b">B ${value(pair.b)}</tspan><tspan x="${box.x+7}" dy="15" class="sector-speed-unit">${kindLabel} · GPS km/h</tspan></text></g>`);
  }
  mapSVG.insertAdjacentHTML('beforeend','<g class="sector-speed-pins">'+markup.join('')+'</g>');
  model.speedPinBoxes=used.map(box=>({...box,width:106,height:37}));
  mapSVG.querySelectorAll('.sector-runner').forEach(group=>mapSVG.append(group));
 }
 // Corners come from A's GPS heading (cornerTurnWindows); B searches the same corner windows at matched GPS positions.
 // Brake: first sustained rise above the brake threshold between corner approach and A's minimum-speed point.
 // Throttle: first sustained rise above the throttle threshold from just before that point to the corner exit.
 let pedalInputs=null,pedalCache=null,pedalJob=0;
 function pedalThresholds(){const inputs=document.querySelectorAll('#lihpao-corners .corner-thresholds input'),value=(input,fallback)=>{const v=Number(input?.value);return Number.isFinite(v)&&v>=0&&v<=99?v:fallback;};return {brake:value(inputs[0],3),throttle:value(inputs[1],10)};}
 function pedalChoice(){const on=key=>!!pedalTools.querySelector(`[data-pedal-kind="${key}"],[data-pedal-side="${key}"]`)?.checked;return {brake:on('brake'),throttle:on('throttle'),a:on('a'),b:on('b')};}
 // A pedal already held when the window opens started earlier: walk back (≤8 s) to where it rose above the threshold.
 function pedalOnset(input,kind,start,end,threshold){
  if(start===null||end===null||end<=start)return null;const found=cornerPedalStart(input,kind,start,end,threshold);if(found!==null)return found;
  const held=at=>{const v=input.value(kind,at);return Number.isFinite(v)?v>threshold:null;};if(held(start)!==true||held(start+.1)!==true||held(start+.2)!==true)return null;
  for(let at=start-.1;at>=Math.max(0,start-8);at-=.1){const h=held(at);if(h===null)return null;if(!h)return at+.1;}return null;
 }
 function computePedalMarks(a,b,thresholds){
  if(typeof cornerTurnWindows!=='function')return null;
  const ia=cornerInput(a,sessions[0]),ib=cornerInput(b,pick.value==='lap'?sessions[1]:null),turns=cornerTurnWindows(a.trace),out={a:[],b:[],turns:turns.length,missing:{}};
  for(const [side,input] of [['a',ia],['b',ib]])for(const kind of ['brake','throttle'])if(!input.trace.points.some((p,n)=>n%25===0&&Number.isFinite(input.value(kind,p.t))))out.missing[side+kind]=true;
  for(const turn of turns){
   const apex=cornerMinimum(ia,turn.start,turn.end)?.at??(turn.start+turn.end)/2;
   const windows={brake:[turn.approach,apex],throttle:[Math.max(turn.start,apex-2),Math.min(turn.windowEnd,turn.end+4)]};
   for(const kind of ['brake','throttle']){
    const [start,end]=windows[kind],threshold=thresholds[kind];
    // One pedal application spanning two linked corners is marked once.
    const add=(side,at)=>{if(at!==null&&!out[side].some(m=>m.kind===kind&&Math.abs(m.at-at)<.3))out[side].push({kind,at,turn:turn.id});};
    add('a',pedalOnset(ia,kind,start,end,threshold));
    const startB=cornerMatchTime(a.trace,b.trace,start),endB=cornerMatchTime(a.trace,b.trace,end);add('b',pedalOnset(ib,kind,startB,endB,threshold));
   }
  }
  return out;
 }
 function drawPedalMarks(){
  mapSVG.querySelector('.sector-pedal-marks')?.remove();
  const choice=pedalChoice(),status=pedalTools.querySelector('.pedal-status'),setStatus=text=>{if(status.textContent!==text)status.textContent=text;};
  if(!model?.project||!pedalInputs||!(choice.brake||choice.throttle)){setStatus('');return;}
  const {a,b}=pedalInputs,thresholds=pedalThresholds(),key=[a.trace,b.trace,a.start,b.start,pick.value,thresholds.brake,thresholds.throttle];
  if(!pedalCache||key.some((v,i)=>v!==pedalCache.key[i])){
   const job=++pedalJob;pedalCache={key,marks:null};setStatus(L('計算各彎煞車／開油點…','Finding brake / throttle points…'));
   setTimeout(()=>{if(job!==pedalJob)return;try{pedalCache.marks=computePedalMarks(a,b,thresholds);}catch(error){pedalCache.marks={a:[],b:[],turns:0,missing:{},error:error.message};}drawPedalMarks();},0);return;
  }
  const marks=pedalCache.marks;if(!marks)return;
  const group=document.createElementNS('http://www.w3.org/2000/svg','g');group.setAttribute('class','sector-pedal-marks');
  const kindLabel=kind=>kind==='brake'?L('煞車點','Brake point'):L('開油點','Throttle on'),counts=[],readers={a:cornerInput(a,sessions[0]),b:cornerInput(b,pick.value==='lap'?sessions[1]:null)};
  for(const side of ['a','b']){
   if(!choice[side])continue;const geometry=side==='a'?model.ga:model.gb;
   for(const kind of ['brake','throttle']){
    if(!choice[kind])continue;const list=marks[side].filter(m=>m.kind===kind);counts.push(side.toUpperCase()+(kind==='brake'?'▲':'●')+(marks.missing[side+kind]?L('無通道','n/a'):list.length));
    for(const mark of list){
     const point=timingTraceAt(geometry,mark.at);if(!point)continue;const p=model.project(point),speed=cornerSpeed(readers[side],mark.at);
     const shape=kind==='brake'?`<path d="M${p.x},${p.y-11}L${p.x+10},${p.y+7}L${p.x-10},${p.y+7}Z"/>`:`<circle cx="${p.x}" cy="${p.y}" r="8"/>`;
     group.insertAdjacentHTML('beforeend',`<g class="sector-pedal-mark" data-kind="${kind}" data-side="${side}" data-turn="${mark.turn}" data-at="${mark.at}"><title>${mark.turn} · ${side.toUpperCase()} ${kindLabel(kind)} · ${L('圈內 ','Lap ')}${format(mark.at)}${Number.isFinite(speed)?' · '+speed.toFixed(0)+' km/h':''}</title>${shape}</g>`);
    }
   }
  }
  const before=mapSVG.querySelector('.sector-turn-labels,.sector-speed-pins,.sector-runner');if(before)mapSVG.insertBefore(group,before);else mapSVG.append(group);
  setStatus(marks.error?L('無法計算：','Could not compute: ')+marks.error:L(marks.turns+' 彎','Corners '+marks.turns)+' · '+counts.join(' '));
  status.title=L('▲ 煞車點　● 開油點　實心 A／空心 B　「無通道」表示該資料沒有煞車／油門數據','▲ brake point  ● throttle on  filled A / hollow B  "n/a" means no brake / throttle channel');
 }
 pedalTools.addEventListener('change',event=>{
  const state={};for(const input of pedalTools.querySelectorAll('input'))state[input.dataset.pedalKind||input.dataset.pedalSide]=input.checked;try{localStorage.setItem('trackfusion.pedal-marks',JSON.stringify(state));}catch{}
  drawPedalMarks();
 });
 // Corner analysis thresholds (lihpao-corners.js) also drive these marks.
 document.addEventListener('change',event=>{if(event.target.closest?.('#lihpao-corners .corner-thresholds'))drawPedalMarks();});
 mapTools.querySelector('button').onclick=()=>{if(!model||model.error)return;resetSpeedPins(model.ga);drawSpeedPins();updateMarker(lapInput(0));};mapAction.onchange=()=>{pending=null;};
 function updateMarker(a){
  if(!model||model.error||!a||mapPreview.hidden)return;
  const elapsed=currentComparisonTime(0)-a.start,positions=trackRacePositions(model.ga,model.gb,elapsed);
  if(!model.deltaMemo||!playing||elapsed<model.deltaMemo.at||elapsed-model.deltaMemo.at>=.1){
   model.deltaMemo={at:elapsed,a:cuts?.length===2?trackSectorDelta(memo[0],memo[1],model.rows[0],elapsed):trackPositionDelta(memo[0],memo[1],elapsed,'a')};
  }
  const occupied=[...(model.speedPinBoxes||[])];
  for(const source of ['a','b']){
   const group=mapSVG.querySelector('.sector-runner-'+source);if(!group)continue;
   const p=positions[source];group.toggleAttribute('hidden',!p);if(!p)continue;
   const q=model.project(p),marker=group.querySelector('circle'),label=group.querySelector('text');
   marker.setAttribute('cx',q.x);marker.setAttribute('cy',q.y);label.setAttribute('x',q.x+13);label.setAttribute('y',q.y+(source==='a'?-12:20));
   group.dataset.finished=String(elapsed>=(source==='a'?model.ga:model.gb).points.at(-1).t);
   if(source!=='a')continue;
   const raw=model.deltaMemo[source],delta=raw!==null&&Math.abs(raw)<.0005?0:raw,box=group.querySelector('.sector-runner-delta'),text=box.querySelector('text');
   const value=(cuts?.length===2?L('區段 Δ ','Segment Δ '):'A−B ')+(delta===null?'—':(delta>=0?'+':'−')+Math.abs(delta).toFixed(3)+'s');
   if(text.textContent!==value)text.textContent=value;
   box.setAttribute('aria-valuenow',String(Math.max(0,Math.min(model.ga.points.at(-1).t,elapsed))));
   const offsets=[[15,-49],[-151,-49],[15,-82],[-151,-82],[15,48],[-151,48]];
   const candidates=offsets.map(([dx,dy])=>({x:Math.max(4,Math.min((model.mapWidth||720)-140,q.x+dx)),y:Math.max(4,Math.min((model.mapHeight||420)-28,q.y+dy)),width:136,height:24}));
   const placement=candidates.find(c=>occupied.every(o=>c.x+c.width<o.x-3||c.x>o.x+o.width+3||c.y+c.height<o.y-3||c.y>o.y+o.height+3))||candidates[0];occupied.push(placement);
   box.setAttribute('transform',`translate(${placement.x},${placement.y})`);
   const link=group.querySelector('.sector-delta-link');link.setAttribute('x1',q.x);link.setAttribute('y1',q.y);link.setAttribute('x2',placement.x+placement.width/2);link.setAttribute('y2',placement.y+placement.height/2);
   group.dataset.delta=delta===null?'':String(delta);group.dataset.deltaSign=delta===null?'unknown':delta>0?'slower':delta<0?'faster':'equal';
  }
 }
 let mapDrag=null,suppressMapClickUntil=0;
 // Wheel zoom around the pointer, drag empty map to pan while zoomed, double-click to reset (v0.1.141).
 const mapZoom={z:1,cx:NaN,cy:NaN};let lastDrawInputs=null,zoomFrame=0,mapPan=null;
 function redrawZoom(){if(zoomFrame)return;zoomFrame=requestAnimationFrame(()=>{zoomFrame=0;if(!model?.zoomBase||!lastDrawInputs||mapDrag)return;draw(lastDrawInputs.a,lastDrawInputs.b);updateMarker(lapInput(0));if(typeof requestComparisonPaint==='function')requestComparisonPaint();});}
 function clampZoomCentre(){const b=model.zoomBase;mapZoom.cx=Math.max(b.minX,Math.min(b.maxX,mapZoom.cx));mapZoom.cy=Math.max(b.minY,Math.min(b.maxY,mapZoom.cy));}
 function svgPoint(event,inverse){const m=inverse||mapSVG.getScreenCTM()?.inverse();return m?new DOMPoint(event.clientX,event.clientY).matrixTransform(m):null;}
 mapSVG.addEventListener('wheel',event=>{
  if(!model?.zoomBase||mapDrag)return;event.preventDefault();const q=svgPoint(event);if(!q)return;
  const {k}=model.zoomBase,w=model.mapWidth,h=model.mapHeight,z=mapZoom.z,next=Math.max(1,Math.min(12,z*Math.exp(-event.deltaY*.0015)));if(Math.abs(next-z)<1e-6)return;
  const tx=mapZoom.cx+(q.x-w/2)/(k*z),ty=mapZoom.cy+(q.y-h/2)/(k*z);
  mapZoom.z=next;if(next<=1){mapZoom.cx=NaN;mapZoom.cy=NaN;}else{mapZoom.cx=tx-(q.x-w/2)/(k*next);mapZoom.cy=ty-(q.y-h/2)/(k*next);clampZoomCentre();}
  redrawZoom();
 },{passive:false});
 mapSVG.addEventListener('pointerdown',event=>{
  if(event.button!==0||event.isPrimary===false||mapDrag||mapZoom.z<=1||!model?.zoomBase||event.target.closest('.sector-endpoint,.sector-speed-pin,.sector-runner-delta,.sector-runner-a .sector-live-a,.sector-turn-label'))return;
  const inverse=mapSVG.getScreenCTM()?.inverse();if(!inverse)return;const q=svgPoint(event,inverse);mapPan={pointer:event.pointerId,x:q.x,y:q.y,cx:mapZoom.cx,cy:mapZoom.cy,moved:false,inverse};
 });
 mapSVG.addEventListener('pointermove',event=>{
  const g=mapPan;if(!g||g.pointer!==event.pointerId)return;const q=svgPoint(event,g.inverse),dx=q.x-g.x,dy=q.y-g.y;
  if(!g.moved){if(Math.hypot(dx,dy)<5)return;g.moved=true;mapPreview.classList.add('sector-map-panning');try{mapSVG.setPointerCapture(event.pointerId);}catch{}}
  const {k}=model.zoomBase;mapZoom.cx=g.cx-dx/(k*mapZoom.z);mapZoom.cy=g.cy-dy/(k*mapZoom.z);clampZoomCentre();redrawZoom();
 });
 const endPan=event=>{const g=mapPan;if(!g||event&&event.pointerId!==g.pointer)return;mapPan=null;mapPreview.classList.remove('sector-map-panning');if(g.moved)suppressMapClickUntil=performance.now()+250;};
 mapSVG.addEventListener('pointerup',endPan);mapSVG.addEventListener('pointercancel',endPan);
 mapSVG.addEventListener('dblclick',event=>{if(mapZoom.z<=1||event.target.closest('.sector-endpoint,.sector-speed-pin,.sector-runner-delta'))return;mapZoom.z=1;mapZoom.cx=NaN;mapZoom.cy=NaN;redrawZoom();});
 function validMapDrag(g){return sectorMode&&g.model===model&&(g.pinIndex===null||speedPins.length===g.pins.length)&&g.inputs.every((input,i)=>{const s=sessions[i];return input.points===s.points&&input.reference===s.referenceLap&&input.offset===s.offset&&input.lap===s.playbackLapId&&input.url===s.url&&input.nativeId===s.nativeId;});}
 function finishMapDrag(cancel=false){const g=mapDrag;if(!g)return;mapDrag=null;suppressMapClickUntil=performance.now()+250;mapPreview.classList.remove('sector-map-dragging');try{if(mapSVG.hasPointerCapture(g.pointer))mapSVG.releasePointerCapture(g.pointer);}catch{}
  if(g.labelOnly){if(cancel&&validMapDrag(g)){pinOffsets=g.offsets;drawSpeedPins();}return;}
  if(g.endpoint!==null&&validMapDrag(g)){if(cancel){cuts=g.cuts;drawSelection();}else applySelection();}
  if(cancel&&validMapDrag(g)){if(g.pinIndex!==null){speedPins=g.pins;pinKinds=g.kinds;drawSpeedPins();return;}seekFromLane(0,g.initialTime+sessions[0].offset);if(g.hold){window.csvAlignmentHold=g.hold;sessions.forEach((s,i)=>{const frame=g.hold.frames?.[i];if(frame?.url===s.url&&s.video)try{s.video.currentTime=frame.time;}catch{}});}}
 }
 mapSVG.onpointerdown=event=>{
  if(event.button!==0||event.isPrimary===false||!model?.ap||!event.target.closest('.sector-endpoint,.sector-speed-pin,.sector-runner-delta,.sector-runner-a .sector-live-a'))return;
  event.preventDefault();event.stopPropagation();const matrix=mapSVG.getScreenCTM();if(!matrix)return;
  const endpoint=event.target.closest('.sector-endpoint');if(endpoint&&(!cuts||pending!==null))return;
  const pin=event.target.closest('.sector-speed-pin'),pointer=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()),at=endpoint?Number(endpoint.dataset.at):pin?Number(pin.dataset.at):currentComparisonTime(0)-model.start,position=timingTraceAt(model.ga,Math.max(0,Math.min(model.ga.points.at(-1).t,at)));if(!position)return;
  const anchor=model.project(position);mapDrag={model,pinIndex:pin?Number(pin.dataset.pinIndex):null,pins:[...speedPins],kinds:[...pinKinds],pointer:event.pointerId,inverse:matrix.inverse(),rect:mapSVG.getBoundingClientRect(),dx:pointer.x-anchor.x,dy:pointer.y-anchor.y,initialTime:t,last:at,hold:window.csvAlignmentHold,inputs:sessions.map(s=>({points:s.points,reference:s.referenceLap,offset:s.offset,lap:s.playbackLapId,url:s.url,nativeId:s.nativeId}))};
  mapDrag.endpoint=endpoint?Number(endpoint.dataset.endpoint):null;mapDrag.cuts=cuts?[...cuts]:null;
  mapDrag.labelOnly=!!pin&&!event.target.closest('circle');mapDrag.offsets=pinOffsets.map(value=>value?{...value}:value);mapDrag.startPointer={x:pointer.x,y:pointer.y};mapDrag.anchor=anchor;
  if(mapDrag.labelOnly){const box=pin.querySelector('rect');mapDrag.box={x:Number(box.getAttribute('x')),y:Number(box.getAttribute('y'))};mapPreview.classList.add('sector-map-dragging');try{mapSVG.setPointerCapture(event.pointerId);}catch{}return;}
  // Speed pins are measurement markers only: moving one never touches playback (only clicking the track seeks).
  if(pin){mapPreview.classList.add('sector-map-dragging');try{mapSVG.setPointerCapture(event.pointerId);}catch{}return;}
  playing=false;$('#play').textContent='▶ 播放';sessions.forEach(s=>s.video?.pause());clearCSVAlignmentHold();mapPreview.classList.add('sector-map-dragging');try{mapSVG.setPointerCapture(event.pointerId);}catch{}
 };
 mapSVG.onpointermove=event=>{
  const g=mapDrag;if(!g||g.pointer!==event.pointerId)return;event.preventDefault();if(!validMapDrag(g)){finishMapDrag();return;}
  const rect=mapSVG.getBoundingClientRect();if(['x','y','width','height'].some(key=>Math.abs(rect[key]-g.rect[key])>.5)){finishMapDrag(true);return;}
  const pointer=new DOMPoint(event.clientX,event.clientY).matrixTransform(g.inverse);
  if(g.labelOnly){pinOffsets[g.pinIndex]={dx:g.box.x+pointer.x-g.startPointer.x-g.anchor.x,dy:g.box.y+pointer.y-g.startPointer.y-g.anchor.y};drawSpeedPins();return;}
  const at=trackMapTime(model.ga,model.ap,{x:pointer.x-g.dx,y:pointer.y-g.dy},g.last);if(at===null)return;g.last=at;
  if(g.pinIndex!==null){const position=timingTraceAt(model.ga,at);if(position){speedPins[g.pinIndex]=position.distance/model.ga.distance;pinKinds[g.pinIndex]='manual';drawSpeedPins();}return;}
  if(g.endpoint!==null){const position=timingTraceAt(model.ga,at);if(!position)return;const fraction=position.distance/model.ga.distance;if(g.endpoint===0&&fraction>=cuts[1]-.005||g.endpoint===1&&fraction<=cuts[0]+.005)return;cuts[g.endpoint]=fraction;drawSelection();}
  seekFromLane(0,model.start+at+sessions[0].offset);updateMarker({start:model.start});requestComparisonPaint();
 };
 mapSVG.onpointerup=event=>{if(mapDrag?.pointer===event.pointerId){mapSVG.onpointermove(event);finishMapDrag();}};
 mapSVG.onpointercancel=mapSVG.onlostpointercapture=()=>finishMapDrag(true);
 window.addEventListener('blur',()=>finishMapDrag(true));document.addEventListener('keydown',event=>{if(event.key==='Escape'&&mapDrag){event.preventDefault();event.stopImmediatePropagation();finishMapDrag(true);}},true);
 mapSVG.onclick=event=>{
  if(mapDrag||performance.now()<suppressMapClickUntil||event.target.closest('.sector-endpoint,.sector-speed-pin,.sector-runner-delta,.sector-runner-a .sector-live-a'))return;
  if(!model?.ap)return;const svg=event.currentTarget,turn=event.target.closest('.sector-turn-label'),point=turn?model.project(timingTraceAt(model.ga,Number(turn.dataset.at))):new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());let best=Infinity,index=0;
  model.ap.forEach((p,i)=>{const d=Math.hypot(p.x-point.x,p.y-point.y);if(d<best){best=d;index=i;}});if(best>24)return;
  const fraction=model.ga.points[index].distance/model.ga.distance;
  if(mapAction.value!=='sector'){const at=trackMapTime(model.ga,model.ap,point,currentComparisonTime(0)-model.start);if(at===null)return;playing=false;$('#play').textContent='▶ 播放';sessions.forEach(s=>s.video?.pause());clearCSVAlignmentHold();seekFromLane(0,model.start+at+sessions[0].offset);updateMarker({start:model.start});requestComparisonPaint();return;}
  if(pending===null){cuts=null;pending=fraction;selection.hidden=false;selection.textContent=L('起點 A 已選，請點選終點 B（沿行車方向）。','Start A selected. Click end B further along the lap.');drawSelection();return;}
  if(fraction<=pending+.005){panel.querySelector('.sector-status').textContent=L('終點需在起點之後；可重設後重新選取。','End must follow start; reset to select again.');return;}
  cuts=[pending,fraction];pending=null;applySelection();
 };
 const reset=()=>{cuts=null;pending=null;selection.hidden=true;if(memo)memo[4]=null;refresh();};pick.onchange=()=>refresh();count.onchange=()=>{countAuto=false;reset();};panel.querySelector('.sector-reset').onclick=reset;
 // Add an explicitly labelled, GPS-derived speed channel without substituting
 // RCZ data for any saved CSV/raw/OBD channel or changing the B session.
 const gpsSpeedKey='gps-derived-speed';let xyStamp=null;
 const gpsXY=()=>sectorMode&&model&&!model.error;
 const referenceXY=()=>gpsXY()&&pick.value==='rcz';
 function referenceChannel(metric){return [...(sessions[1].referenceLap?.telemetry?.channels||[])].filter(c=>c.metric===metric&&c.points?.length).sort((a,b)=>((b.group==='canbus'?10:0)+(metric==='throttle'&&b.id===10071?1:0))-((a.group==='canbus'?10:0)+(metric==='throttle'&&a.id===10071?1:0)))[0]||null;}
 function referenceValue(channel,at){
  const points=channel?.points;if(!points?.length||!Number.isFinite(at)||at<points[0].t||at>sessions[1].referenceLap.bestLapSeconds)return null;
  let lo=0,hi=points.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(points[mid].t<=at)lo=mid;else hi=mid-1;}
  const p=points[lo];if(at-p.t>1)return null;return p.value*(channel.metric==='speed'&&channel.unit==='m/s'?3.6:1);
 }
 const originalCatalog=xyRefreshCatalog;xyRefreshCatalog=function(){originalCatalog();if(gpsXY()){
  const entry={key:gpsSpeedKey,metric:'speed',label:L('GPS 推算速度','GPS-derived speed'),unit:'km/h',group:'calc',color:'#40d9ec'};xyCatalog.set(gpsSpeedKey,entry);telemetryChannels[gpsSpeedKey]={label:entry.label,unit:entry.unit,color:entry.color};
  if(referenceXY())for(const channel of sessions[1].referenceLap?.telemetry?.channels||[]){const metric=channel.metric,key=['speed','throttle','brake','clutch'].includes(metric)?metric:'metric:'+metric;if(xyCatalog.has(key)||!metrics[metric])continue;const entry={key,metric,label:metrics[metric][0],unit:metric==='speed'?'km/h':channel.unit,group:'auto',default:true,color:xyColors[xyCatalog.size%xyColors.length]};xyCatalog.set(key,entry);telemetryChannels[key]={label:entry.label,unit:entry.unit,color:entry.color};}
 }else{xyCatalog.delete(gpsSpeedKey);delete telemetryChannels[gpsSpeedKey];}};
 const originalSourceEnd=xySourceEnd;xySourceEnd=function(s){return referenceXY()&&s===sessions[1]?model.gb.points.at(-1).t:originalSourceEnd(s);};
 const originalFullRange=xyFullRange;xyFullRange=function(source){return referenceXY()&&source===1?{source:1,start:0,end:model.gb.points.at(-1).t,userSet:false}:originalFullRange(source);};
 const originalFrame=xyDisplayFrame;xyDisplayFrame=function(){const frame=originalFrame();if(!referenceXY())return frame;
  const ranges=frame.ranges.map(r=>r.source!==1?r:frame.mode==='manual'?{...r,...comparisonState.ranges[frame.ranges.indexOf(r)]}:frame.mode==='follow'?r:{...r,start:0,end:model.gb.points.at(-1).t});
  return {...frame,ranges,builds:frame.mode==='follow'?frame.builds:ranges,duration:frame.mode==='follow'?frame.duration:Math.max(.001,...ranges.map(r=>r.end-r.start)),hasComparison:ranges[0].source!==ranges[1].source};
 };
 const originalChartBinding=chartBinding;chartBinding=function(source,key){if(gpsXY()&&key===gpsSpeedKey)return {metric:'speed',group:'calc',unit:'km/h',virtual:'gps-speed'};if(referenceXY()&&source===1){const entry=xyCatalog.get(key);return entry?.default?referenceChannel(entry.metric):null;}return originalChartBinding(source,key);};
 const originalChartSample=chartSample;chartSample=function(source,key,at){
  if(gpsXY()&&key===gpsSpeedKey){const start=source===0?model.start:referenceXY()?0:lapInput(1)?.start;return Number.isFinite(start)?trackSpeedAt(source===0?model.ga:model.gb,at-start):null;}
  return referenceXY()&&source===1?referenceValue(chartBinding(source,key),at):originalChartSample(source,key,at);
 };
 const originalSeries=comparisonSeries;comparisonSeries=function(r,key){
  if(gpsXY()&&key===gpsSpeedKey){const samples=Math.min(1200,Math.max(2,Math.ceil((r.end-r.start)*10))),points=[];for(let n=0;n<=samples;n++){const at=r.start+(r.end-r.start)*n/samples;points.push({x:at-r.start,value:chartSample(r.source,key,at)});}return minMaxChartPoints(points);}
  if(referenceXY()&&r.source===1){const channel=chartBinding(1,key);if(!channel)return [];const raw=[{x:0,value:referenceValue(channel,r.start)}];let previous=null;for(const p of channel.points){if(p.t<r.start||p.t>r.end)continue;if(previous&&p.t-previous.t>1)raw.push({x:previous.t+Math.min(1,(p.t-previous.t)/2)-r.start,value:null});raw.push({x:p.t-r.start,value:referenceValue(channel,p.t)});previous=p;}raw.push({x:r.end-r.start,value:referenceValue(channel,r.end)});return minMaxChartPoints(raw);}
  return originalSeries(r,key);
 };
 const originalClock=currentComparisonTime;currentComparisonTime=function(source){return referenceXY()&&source===1?originalClock(0)-model.start:originalClock(source);};
 const originalOverviewBounds=comparisonOverviewBounds;comparisonOverviewBounds=function(s){return referenceXY()&&s===sessions[1]?{start:0,end:model.gb.points.at(-1).t,duration:model.gb.points.at(-1).t,limited:false}:originalOverviewBounds(s);};
 const originalPlaybackMarker=updateComparisonPlaybackMarker;updateComparisonPlaybackMarker=function(g,data){const result=originalPlaybackMarker(g,data),range=data.frameRanges?.[comparisonState.active];if(referenceXY()&&range?.source===1){
  const at=currentComparisonTime(1),inside=at>=range.start&&at<=range.end,available=!!timingTraceAt(model.gb,at);comparisonPlaybackMarker.hidden=false;comparisonOverviewMarker.hidden=false;comparisonPlaybackMarker.dataset.outside=String(!inside||!available);comparisonOverviewMarker.dataset.outside=String(!available);comparisonPlaybackMarker.querySelector('span').textContent=signedTime(data.view?.mode==='follow'?at:at-range.start)+(available?'':L(' · 無 GPS',' · No GPS'));$('#comparison-overview-label').textContent='B RCZ · '+L('實錄通道／GPS','Recorded channels / GPS')+' · '+signedTime(at);
 }return result;};
 const originalDragStart=startXYPlayheadDrag;startXYPlayheadDrag=function(...args){originalDragStart(...args);if(xyPlayheadDrag&&referenceXY())xyPlayheadDrag.sectorReference=sessions[1].referenceLap;};
 const originalDragValid=xyPlayheadDragValid;xyPlayheadDragValid=function(g){return originalDragValid(g)&&(!g.sectorReference||referenceXY()&&g.sectorReference===sessions[1].referenceLap);};
 const originalSetRange=setComparisonRange;setComparisonRange=function(index,start,end,source=comparisonState.ranges[index].source){if(!referenceXY()||source!==1)return originalSetRange(index,start,end,source);if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return false;const duration=model.gb.points.at(-1).t;start=Math.max(0,Math.min(duration-.001,start));end=Math.max(start+.001,Math.min(duration,end));comparisonState.viewMode='manual';comparisonState.ranges[index]={source,start,end,userSet:true};xyDataCache=null;return true;};
 const originalSeek=seekComparisonData;seekComparisonData=function(source,at){if(referenceXY()&&source===1){seekFromLane(0,model.start+at+sessions[0].offset);return;}return originalSeek(source,at);};
 const originalControls=renderComparisonControls;renderComparisonControls=function(){originalControls();if(referenceXY())for(const input of $$('[data-comparison-source]')){const option=input.querySelector('option[value="1"]');if(option)option.textContent=L('B RCZ · 實錄通道／GPS','B RCZ · Recorded channels / GPS');}};
 function syncSectorXY(){
  const stamp=gpsXY()?[model.ga,model.gb,pick.value,L('zh','en')]:null;
  if(stamp&&xyStamp&&stamp.every((value,i)=>value===xyStamp[i])||!stamp&&!xyStamp)return;
  const entering=!!stamp&&!xyStamp,dataChanged=stamp&&(!xyStamp||stamp.slice(0,3).some((value,i)=>value!==xyStamp[i]));
  xyStamp=stamp;xyDataCache=null;xyDisplayCache=null;chartDataCache=null;
  if(stamp){if(entering)comparisonState.visible=[...new Set([...comparisonState.visible,gpsSpeedKey])];if(dataChanged){comparisonState.viewMode='auto';comparisonState.ranges=[xyFullRange(0),xyFullRange(1)];}}
  else comparisonState.visible=comparisonState.visible.filter(key=>key!==gpsSpeedKey);
  xyCatalogSignature='';xyPickerSignature='';renderComparison();
 }
 const queue=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(refresh);}};
 const oldSources=sources;sources=function(...args){const result=oldSources(...args);queue();return result;};
 const oldHUD=renderHUD;renderHUD=function(...args){const result=oldHUD(...args);if(sectorMode)queue();return result;};
 const oldAdvance=advancePlayback;advancePlayback=function(...args){const result=oldAdvance(...args);if(sectorMode&&model&&!model.error)updateMarker({start:model.start});return result;};
 const oldPanelState=renderPanelState;renderPanelState=function(...args){const result=oldPanelState(...args);modeUI();queue();return result;};
 document.addEventListener('change',event=>{if(event.target.id==='language')queue();});
 panel.addEventListener('toggle',queue);queue();
 new ResizeObserver(()=>{if(sectorMode)queue();}).observe(mapSVG);
 window.trackFusionCompareAI={snapshot(){if(!gpsXY())return null;return {aDuration:model.ga.points.at(-1).t,bDuration:model.gb.points.at(-1).t,bSource:pick.value,cuts:cuts?[...cuts]:null,selected:cuts?.length===2?model.rows[0]:null,turns:lihpaoTurnMarkers(model.ga,lapInput(0)?.track).map(p=>({number:p.number,time:p.at}))};},selectSeconds(start,end){if(!gpsXY()||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>model.ga.points.at(-1).t)throw Error('區段超出目前 A 單圈');const a=timingTraceAt(model.ga,start),b=timingTraceAt(model.ga,end);if(!a||!b||b.distance-a.distance<model.ga.distance*.005)throw Error('區段 GPS 不足或範圍太短');cuts=[a.distance/model.ga.distance,b.distance/model.ga.distance];pending=null;applySelection();},restoreCuts(value){if(!gpsXY())return;if(value?.length===2){cuts=[...value];applySelection();}else reset();}};
})();
