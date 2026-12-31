'use strict';
const cornerTiming=typeof module!=='undefined'?require('./lap-timing-core.js'):{timingGeometry,timingTraceAt,timingPositionDelta};
function cornerHeading(a,b,scale){return Math.atan2((b.lon-a.lon)*scale,b.lat-a.lat)*180/Math.PI;}
function cornerWindowLayout(groups,duration){
 const turns=groups.filter(g=>Number.isFinite(g.start)&&Number.isFinite(g.end)&&g.start>=0&&g.end>g.start&&g.end<=duration).map(g=>({...g})).sort((a,b)=>a.start-b.start);
 if(turns.some((g,i)=>i&&g.start<turns[i-1].end-.001))return [];
 return turns.map((g,i)=>({...g,id:'C'+String(i+1).padStart(2,'0'),windowStart:i?(turns[i-1].end+g.start)/2:0,windowEnd:i<turns.length-1?(g.end+turns[i+1].start)/2:duration,approach:Math.max(i?turns[i-1].end:0,g.start-6)}));
}
function cornerTurnWindows(trace){
 const geometry=cornerTiming.timingGeometry(trace);if(!geometry)return [];
 const duration=trace.points.at(-1).t,step=Math.max(.1,duration/4000),groups=[];let group=null;
 for(let at=.6;at<duration-.6;at+=step){
  const before=cornerTiming.timingTraceAt(geometry,at-.6),p=cornerTiming.timingTraceAt(geometry,at),after=cornerTiming.timingTraceAt(geometry,at+.6);if(!before||!p||!after)continue;
  const angle=(cornerHeading(p,after,geometry.scale)-cornerHeading(before,p,geometry.scale)+540)%360-180,yaw=angle/.6,sign=Math.sign(yaw);if(Math.abs(yaw)<4)continue;
  if(!group||group.sign!==sign||at-group.end>.8){group={start:at,end:at,sign,angle:0};groups.push(group);}group.end=at;group.angle+=Math.abs(yaw)*step;
 }
 const turns=groups.filter(g=>g.end-g.start>=.6&&g.angle>=20);
 return cornerWindowLayout(turns,duration);
}
function cornerMatchTime(current,reference,at){
 if(!Number.isFinite(at)||at<0||at>current.points.at(-1).t)return null;
 const match=cornerTiming.timingPositionDelta(current,{trace:reference,bestLapSeconds:reference.points.at(-1).t},at,current.points.at(-1).t);return match.delta===null?null:at-match.delta;
}
function cornerSpeed(input,at){const speed=input.value?.('speed',at);if(Number.isFinite(speed))return speed>=0&&speed<=450?speed:null;if(input.hasSpeed)return null;const geometry=cornerTiming.timingGeometry(input.trace),a=cornerTiming.timingTraceAt(geometry,Math.max(0,at-.35)),b=cornerTiming.timingTraceAt(geometry,Math.min(input.trace.points.at(-1).t,at+.35));if(!a||!b)return null;const dt=Math.min(input.trace.points.at(-1).t,at+.35)-Math.max(0,at-.35),value=dt>0?(b.distance-a.distance)/dt*3.6:null;return Number.isFinite(value)&&value>=0&&value<=450?value:null;}
function cornerContinuous(trace,start,end){return trace.points.every((p,i)=>!i||p.t<start||trace.points[i-1].t>end||p.t-trace.points[i-1].t<=2);}
function cornerMinimum(input,start,end){
 if(start===null||end===null||end<=start||!cornerContinuous(input.trace,start,end))return null;const geometry=cornerTiming.timingGeometry(input.trace),samples=Math.min(1200,Math.max(2,Math.ceil((end-start)*10)));let best=null;
 for(let n=0;n<=samples;n++){const at=start+(end-start)*n/samples;if(!cornerTiming.timingTraceAt(geometry,at))continue;const value=cornerSpeed(input,at);if(Number.isFinite(value)&&(!best||value<best.speed))best={at,speed:value};}return best;
}
function cornerPedalStart(input,metric,start,end,threshold){
 if(!input.value||start===null||end===null||end<=start)return null;
 const samples=Math.min(1200,Math.max(3,Math.ceil((end-start)*10))),step=(end-start)/samples;let previous=null;
 for(let n=0;n<=samples;n++){const at=start+n*step,value=input.value(metric,at);if(!Number.isFinite(value)){previous=null;continue;}
  if(previous!==null&&previous<=threshold&&value>threshold){const a=input.value(metric,at+.1),b=input.value(metric,at+.2);if(at+.2<=end&&Number.isFinite(a)&&Number.isFinite(b)&&a>threshold&&b>threshold)return at;}
  previous=value;
 }return null;
}
function compareLihpaoCorners(a,b,options={}){
 const ga=cornerTiming.timingGeometry(a.trace),gb=cornerTiming.timingGeometry(b.trace);if(!ga||!gb)return [];
 const turns=options.turns?cornerWindowLayout(options.turns,b.trace.points.at(-1).t):cornerTurnWindows(b.trace),brakeThreshold=options.brakeThreshold??3,throttleThreshold=options.throttleThreshold??10;
 return turns.map((turn,index)=>{
  const minimumB=cornerMinimum(b,turn.start,turn.end),referencePoint=options.apex?.[turn.id]??minimumB?.at??(turn.start+turn.end)/2;
  const aStart=cornerMatchTime(b.trace,a.trace,turn.start),aEnd=cornerMatchTime(b.trace,a.trace,turn.end),aPoint=cornerMatchTime(b.trace,a.trace,referencePoint),minimumA=cornerMinimum(a,aStart,aEnd);
  const startA=cornerMatchTime(b.trace,a.trace,turn.windowStart),endA=cornerMatchTime(b.trace,a.trace,turn.windowEnd),segmentA=startA!==null&&endA!==null&&endA>startA&&cornerContinuous(a.trace,startA,endA)?endA-startA:null,segmentB=cornerContinuous(b.trace,turn.windowStart,turn.windowEnd)?turn.windowEnd-turn.windowStart:null;
  const distanceAt=at=>at===null?null:cornerTiming.timingTraceAt(gb,at)?.distance??null,apexDistance=distanceAt(referencePoint);
  function pedal(metric,threshold){
   const approach=metric==='brake'?turn.approach:Math.max(turn.start,referencePoint-2),end=metric==='brake'?referencePoint:Math.min(turn.windowEnd,turn.end+4),as=cornerMatchTime(b.trace,a.trace,approach),ae=cornerMatchTime(b.trace,a.trace,end);
   const atA=cornerPedalStart(a,metric,as,ae,threshold),atB=cornerPedalStart(b,metric,approach,end,threshold),refA=atA===null?null:cornerMatchTime(a.trace,b.trace,atA),da=distanceAt(refA),db=distanceAt(atB);
   return {a:da===null||apexDistance===null?null:da-apexDistance,b:db===null||apexDistance===null?null:db-apexDistance,delta:da===null||db===null?null:da-db};
  }
  return {...turn,index,referencePoint,manualApex:Number.isFinite(options.apex?.[turn.id]),aPoint,minimumA:minimumA?.speed??null,minimumB:minimumB?.speed??null,pointA:aPoint===null?null:cornerSpeed(a,aPoint),pointB:cornerSpeed(b,referencePoint),segmentA,segmentB,delta:segmentA===null||segmentB===null?null:segmentA-segmentB,brake:pedal('brake',brakeThreshold),throttle:pedal('throttle',throttleThreshold)};
 });
}
if(typeof module!=='undefined')module.exports={cornerTurnWindows,cornerMatchTime,cornerPedalStart,compareLihpaoCorners,cornerWindowLayout};
if(typeof document!=='undefined')(()=>{
 const section=document.createElement('section');section.id='lihpao-corners';section.dataset.literal='';document.querySelector('#track-sectors .sector-body').prepend(section);
 section.innerHTML='<h3></h3><p class="corner-note"></p><div class="corner-thresholds"><label></label><label></label></div><div class="corner-report" role="status"></div>';
 const brake=document.createElement('input'),throttle=document.createElement('input');for(const input of [brake,throttle]){input.type='number';input.min='0';input.max='99';input.step='1';}brake.value='3';throttle.value='10';section.querySelectorAll('label')[0].append(brake);section.querySelectorAll('label')[1].append(throttle);
 const reset=document.createElement('button');reset.type='button';reset.className='corner-reset';section.querySelector('.corner-thresholds').append(reset);
 let lastKey=null,context=null,apex={},turns=[],revision=0,traceKey=null,aiRows=[];
 const say=(zh,en)=>document.documentElement.lang==='en'?en:zh,number=(v,unit='',digits=1)=>Number.isFinite(v)?v.toFixed(digits)+unit:'—',delta=(v,unit,digits=1)=>Number.isFinite(v)?(v>0?'+':'')+v.toFixed(digits)+unit:'—';
 function update(value,force=false){
  context=value;if(!value){lastKey=null;aiRows=[];revision++;section.hidden=true;return;}
  const key=[value.a.trace,value.b.trace,value.a.session?.points,value.b.session?.points,value.a.start,value.b.start,brake.value,throttle.value,document.documentElement.lang];if(!force&&lastKey&&key.every((v,i)=>v===lastKey[i]))return;lastKey=key;
  if(traceKey!==value.b.trace){apex={};traceKey=value.b.trace;turns=cornerTurnWindows(value.b.trace);}
  section.hidden=!/lihpao|麗寶/i.test(value.a.track||value.b.track||'');if(section.hidden)return;
  aiRows=[];const version=++revision;section.querySelector('h3').textContent=say('麗寶逐彎比較 · 分析區段','Lihpao corner comparison · analysis zones');
  reset.textContent=say('重設分析區段','Reset detected zones');
  section.querySelector('.corner-note').textContent=say('C 編號為自動辨識區段，尚未對應官方 T1–T23。同位置速度預設取 B 彎中最低速位置，可用目前位置指定彎心。秒差 A−B：＋A 較慢。踏板位置以參考點為 0m，位置差＋表示 A 較晚，屬 GPS 估算。門檻需持續超過 0.2 秒；缺少通道、沒有獨立踩踏事件或匹配不可靠時顯示 —。','C numbers are detected zones, not verified official T1–T23. The comparison point defaults to B minimum speed; set an apex from the current position. Time A−B: + A slower. Pedal positions are GPS estimates relative to that point; + means A later. A threshold must be exceeded for 0.2 seconds. Missing channels, no distinct pedal onset, or unreliable matching show —.')+' '+say('速度來源：A ','Speed source: A ')+(value.a.hasSpeed?say('原始通道','recorded'):say('GPS 推算','GPS-derived'))+' / B '+(value.b.hasSpeed?say('原始通道','recorded'):say('GPS 推算','GPS-derived'));
  for(const [label,input,text]of [[section.querySelectorAll('label')[0],brake,say('煞車門檻 %','Brake threshold %')],[section.querySelectorAll('label')[1],throttle,say('開油門檻 %','Throttle threshold %')]]){if(label.firstChild!==input)label.firstChild.remove();label.prepend(document.createTextNode(text+' '));}
  const report=section.querySelector('.corner-report');report.textContent=say('計算逐彎差異…','Calculating corner differences…');
  setTimeout(()=>{if(version!==revision)return;const rows=compareLihpaoCorners(value.a,value.b,{brakeThreshold:Number(brake.value),throttleThreshold:Number(throttle.value),apex,turns});aiRows=rows.map(row=>({id:row.id,deltaSeconds:row.delta,minimumA:row.minimumA,minimumB:row.minimumB,pointA:row.pointA,pointB:row.pointB,brake:row.brake,throttle:row.throttle,aStart:cornerMatchTime(value.b.trace,value.a.trace,row.windowStart),aEnd:cornerMatchTime(value.b.trace,value.a.trace,row.windowEnd)}));section.querySelector('h3').textContent=say('麗寶逐彎比較 · ','Lihpao corner comparison · ')+rows.length+say(' 個分析區段',' analysis zones');
   report.innerHTML='<table><thead><tr><th>'+say('分析區段','Zone')+'</th><th>'+say('最低彎速 A / B','Minimum speed A / B')+'</th><th>'+say('同位置速度 A / B','Same-position speed A / B')+'</th><th>'+say('煞車位置 A / B／差','Brake A / B / delta')+'</th><th>'+say('開油位置 A / B／差','Throttle A / B / delta')+'</th><th>'+say('耗時 A / B／秒差','Time A / B / delta')+'</th><th></th></tr></thead><tbody></tbody></table>';
   const body=report.querySelector('tbody');for(const row of rows){const tr=document.createElement('tr'),pedal=p=>number(p.a,'m',0)+' / '+number(p.b,'m',0)+'<small>'+delta(p.delta,'m',0)+'</small>';
    tr.innerHTML='<td><button class="corner-seek" type="button">'+row.id+' '+(row.sign>0?'↱':row.sign<0?'↰':'↝')+'</button><small>'+number(row.referencePoint,'s')+' · '+(row.manualApex?say('已指定彎心','Set apex'):say('B 最低速點','B min-speed point'))+'</small></td><td>'+number(row.minimumA)+' / '+number(row.minimumB)+'<small>km/h · '+delta(row.minimumA!==null&&row.minimumB!==null?row.minimumA-row.minimumB:null,'')+'</small></td><td>'+number(row.pointA)+' / '+number(row.pointB)+'<small>km/h · '+delta(row.pointA!==null&&row.pointB!==null?row.pointA-row.pointB:null,'')+'</small></td><td>'+pedal(row.brake)+'</td><td>'+pedal(row.throttle)+'</td><td>'+number(row.segmentA,'s',3)+' / '+number(row.segmentB,'s',3)+'<small class="'+(row.delta>0?'corner-loss':'corner-gain')+'">'+delta(row.delta,'s',3)+'</small></td><td><button class="corner-apex" type="button">'+say('用目前位置設彎心','Set apex here')+'</button><button class="corner-split" type="button">'+say('在目前位置拆分','Split here')+'</button><button class="corner-merge" type="button">'+say('合併下一區段','Merge next')+'</button></td>';
    tr.querySelector('.corner-seek').onclick=()=>{if(version!==revision||row.aPoint===null)return;playing=false;$('#play').textContent='▶ 播放';seekFromLane(0,value.a.start+row.aPoint+sessions[0].offset);};
    tr.querySelector('.corner-apex').onclick=()=>{if(version!==revision)return;const at=cornerMatchTime(value.a.trace,value.b.trace,currentComparisonTime(0)-value.a.start);if(at===null||at<row.windowStart||at>row.windowEnd){msg(say('請先把播放位置移到此彎範圍內。','Move playback inside this corner first.'));return;}apex[row.id]=at;update(value,true);};body.append(tr);
    tr.querySelector('.corner-split').onclick=()=>{if(version!==revision)return;const at=cornerMatchTime(value.a.trace,value.b.trace,currentComparisonTime(0)-value.a.start);if(at===null||at<=row.start+.3||at>=row.end-.3){msg(say('請移到此轉向區段內、距兩端至少 0.3 秒的位置。','Move inside this turn, at least 0.3s from each end.'));return;}turns.splice(row.index,1,{...row,end:at},{...row,start:at});turns=cornerWindowLayout(turns,value.b.trace.points.at(-1).t);apex={};update(value,true);};
    tr.querySelector('.corner-merge').disabled=row.index===rows.length-1;tr.querySelector('.corner-merge').onclick=()=>{if(version!==revision||row.index>=turns.length-1)return;const next=turns[row.index+1];turns.splice(row.index,2,{...row,end:next.end,sign:row.sign===next.sign?row.sign:0});turns=cornerWindowLayout(turns,value.b.trace.points.at(-1).t);apex={};update(value,true);};
   }if(!rows.length)report.textContent=say('尚無可靠的彎道區段。','No reliable corner zones.');
  },0);
 }
 for(const input of [brake,throttle])input.onchange=()=>{if(!Number.isFinite(Number(input.value))||Number(input.value)<0||Number(input.value)>99){input.value=input===brake?'3':'10';}if(context)update(context,true);};
 reset.onclick=()=>{if(!context)return;turns=cornerTurnWindows(context.b.trace);apex={};update(context,true);};
 window.trackFusionCorners={update,snapshot:()=>JSON.parse(JSON.stringify(aiRows))};
})();
