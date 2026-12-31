'use strict';
// All geometry is generated locally; no tiles, API keys or network requests.
metrics.gps=['GPS 路線','',1];
const routeCache=new WeakMap();
// Sessions with two or more timed laps draw only from the first start-line crossing to the last finished lap, so the
// pit-out before timing and the in-lap after the last finish do not add the pit lane to the outline. The position dot
// still follows the playhead everywhere. Fewer laps (or no lap data) keep the whole recording.
function gpsRouteRange(s){
 const timed=(s.lapAnalysis?.laps||[]).filter(l=>l.began);if(timed.length<2)return null;
 const last=timed.filter(l=>l.finished).at(-1);return last&&last.endIndex>timed[0].startIndex?{from:timed[0].startIndex,to:last.endIndex}:null;
}
function gpsRoute(s){
 if(s.map.lat==null||s.map.lon==null||!s.points.length)return null;
 const laps=s.lapAnalysis?.laps||null,cached=routeCache.get(s.points);if(cached&&cached.laps===laps)return cached;
 const range=gpsRouteRange(s),from=range?range.from:0,to=range?range.to:s.points.length-1;
 const valid=[];let south=90,north=-90,west=180,east=-180;
 for(let n=from;n<=to;n++){const p=s.points[n],lat=num(s,p,'lat'),lon=num(s,p,'lon');if(lat===null||lon===null||Math.abs(lat)>90||Math.abs(lon)>180||(lat===0&&lon===0))continue;valid.push({lat,lon,t:p.t});south=Math.min(south,lat);north=Math.max(north,lat);west=Math.min(west,lon);east=Math.max(east,lon)}
 if(valid.length<2)return null;
 const cos=Math.max(.0001,Math.cos((south+north)/2*Math.PI/180)),dx=(east-west)*cos,dy=north-south;
 const scale=Math.min(144/Math.max(dx,1e-9),104/Math.max(dy,1e-9));
 const project=(lat,lon)=>[80+(lon-(east+west)/2)*cos*scale,60-(lat-(north+south)/2)*scale];
 const stride=Math.max(1,Math.ceil(valid.length/1800));let d='',prev=null;
 for(let i=0;i<valid.length;i++){const p=valid[i];if(i%stride&&i!==valid.length-1)continue;const [x,y]=project(p.lat,p.lon);const jump=prev&&(p.t-prev.t>2||Math.hypot((p.lon-prev.lon)*cos,p.lat-prev.lat)*111320>200);d+=(prev&&!jump?'L':'M')+x.toFixed(2)+','+y.toFixed(2);prev=p;}
 const start=project(valid[0].lat,valid[0].lon),end=project(valid.at(-1).lat,valid.at(-1).lon);let startAngle=0;
 for(let i=1;i<valid.length;i++){const q=project(valid[i].lat,valid[i].lon);if(Math.hypot(q[0]-start[0],q[1]-start[1])>.5){startAngle=Math.atan2(q[1]-start[1],q[0]-start[0])*180/Math.PI;break;}}
 const route={d,project,start,end,startAngle,laps,trimmed:!!range};routeCache.set(s.points,route);return route;
}
function gpsRaceChronoEndpoints(s,route){
 const authored=cleanRaceChronoMarkers(s.csvMetadata?.raceChronoMarkers),confirmed=/lap timing/i.test(s.csvMetadata?.sessionType||'')||Object.hasOwn(s.csvMetadata||{},'raceChronoMarkers'),all=confirmed?s.lapAnalysis?.laps||[]:[],selected=all.find(l=>l.id===s.playbackLapId),laps=selected?[selected]:all;
 const coordinate=index=>{const p=s.points[index],lat=num(s,p,'lat'),lon=num(s,p,'lon');return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180&&(lat!==0||lon!==0)?{lat,lon}:null;};
 const startLap=laps.find(l=>l.began&&!l.gap&&coordinate(l.startIndex)),finishLap=laps.filter(l=>l.finished&&!l.gap&&coordinate(l.endIndex)).at(-1),start=authored.start||(startLap?coordinate(startLap.startIndex):null),finish=authored.finish||(finishLap?coordinate(finishLap.endIndex):null);
 const project=p=>{if(!p)return null;const q=route.project(p.lat,p.lon);return q.every(Number.isFinite)&&q[0]>=4&&q[0]<=156&&q[1]>=4&&q[1]<=116?q:null;};
 const result={start:project(start),end:project(finish),startAngle:Number.isFinite(start?.bearing)?start.bearing-90:0};
 if(result.start&&!Number.isFinite(start?.bearing)&&startLap)for(let n=startLap.startIndex+1;n<=Math.min(startLap.endIndex,startLap.startIndex+180);n++){const q=coordinate(n);if(!q)continue;const next=route.project(q.lat,q.lon),dx=next[0]-result.start[0],dy=next[1]-result.start[1];if(Math.hypot(dx,dy)>.5){result.startAngle=Math.atan2(dy,dx)*180/Math.PI;break;}}
 return result;
}
function gpsEndpointMarkers(route){
 const start=route.start?`<g class="gps-endpoint gps-start" data-gps-marker="start" transform="translate(${route.start[0]},${route.start[1]}) rotate(${route.startAngle||0})"><title>START</title><rect x="-2" y="-5" width="4" height="10" rx=".7" fill="#66f34a" stroke="#07101b" stroke-width="1.1"/></g>`:'';
 if(!route.end)return start;
 const [ex,ey]=route.end,left=ex>145,pole=left?-3:3,flagX=left?-11:3,flagY=ey<18?3:-7,poleTop=flagY<0?flagY:-2,poleBottom=flagY<0?3:flagY+6;let checks='';
 for(let y=0;y<2;y++)for(let x=0;x<4;x++)checks+=`<rect x="${flagX+x*2}" y="${flagY+y*3}" width="2" height="3" fill="${(x+y)%2?'#0b1118':'#f4f8fb'}"/>`;
 return start+`<g class="gps-endpoint gps-finish" data-gps-marker="finish" transform="translate(${ex},${ey})"><title>FINISH</title><path d="M${pole} ${poleBottom}V${poleTop}" stroke="#07101b" stroke-width="2.7"/><path d="M${pole} ${poleBottom}V${poleTop}" stroke="#f4f8fb" stroke-width="1.1"/><rect x="${flagX}" y="${flagY}" width="8" height="6" fill="#fff" stroke="#07101b" stroke-width="1.4"/>${checks}</g>`;
}
const numericHud=hud;
hud=function(w,at){
 if(w.metric!=='gps')return numericHud(w,at);
 const s=sessions[w.source],route=gpsRoute(s),p=sample(s,at),lat=num(s,p,'lat'),lon=num(s,p,'lon'),positionColor=/^#[\da-f]{6}$/i.test(w.appearance?.valueColor||'')?w.appearance.valueColor:w.color;
 let body='<svg viewBox="0 0 160 120"><text x="80" y="60" text-anchor="middle" fill="#93a7bb" font-size="9">匯入含 GPS 座標的 CSV</text></svg>';
 if(route){const point=lat!==null&&lon!==null?route.project(lat,lon):null;body=`<svg viewBox="0 0 160 120" aria-label="離線行駛路線"><path d="${route.d}" fill="none" stroke="#b7c8d8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${point?`<circle class="gps-position gps-position-halo" cx="${point[0]}" cy="${point[1]}" r="6" fill="${positionColor}" fill-opacity=".2"/><circle class="gps-position-core" cx="${point[0]}" cy="${point[1]}" r="3" fill="${positionColor}" stroke="#07101b" stroke-width="1"/>`:''}${gpsEndpointMarkers(gpsRaceChronoEndpoints(s,route))}<text x="151" y="10" text-anchor="end" fill="#859cb3" font-size="7">N ↑</text></svg>`;}
 return `<div class="hud ${selected===w.id?'selected':''}" data-id="${w.id}" style="left:${w.x}%;top:${w.y}%;width:${w.w}%;--accent:${w.color}"><div class="label gps-route-label">GPS ROUTE · OFFLINE</div>${body}</div>`;
};
const standardEditor=editor;
editor=function(){standardEditor();const w=widgets.find(w=>w.id===selected);if(w?.metric==='gps'){for(const id of ['style','maxval'])$('#'+id)?.closest('label')?.remove();const hint=$('#editor .hint');if(hint)hint.textContent='僅標示 RaceChrono 已設定或已確認圈次的起終點；未設定時只顯示路線與目前位置。'}};
// RaceChrono Format 2 embeds units in column headers rather than a unit row.
const genericLoadCSV=loadCSV;
loadCSV=async function(i,file){const before=sessions[i].points;await genericLoadCSV(i,file);const s=sessions[i];if(s.points===before||!s.headers.length)return;const time=s.headers.findIndex(h=>/^Time \(s\)$/i.test(h));if(time>=0){s.map.time=time;s.timeUnit='s'}const can=s.headers.findIndex(h=>/^Speed .*\*canbus$/i.test(h));if(can>=0)s.map.speed=can;const combined=s.headers.findIndex(h=>/Combined acceleration.*\(G\)/i.test(h));if(combined>=0)s.map.g=combined;s.units=s.headers.map((h,j)=>h.match(/\(([^)]+)\)/)?.[1]||(/^[a-z°%.\/]+$/i.test(s.units[j]||'')?s.units[j]:''));const header=s.headers[s.map.speed]||'';if(/m\/s/i.test(header))s.speedUnit='m/s';else if(/km\/h/i.test(header))s.speedUnit='km/h';else if(/mph/i.test(header))s.speedUnit='mph';indexData(s);sources();updateRange();renderHUD();};
function addGPS(){widgets.push({id:nextId++,metric:'gps',style:'number',x:56,y:4,w:20,color:'#42d9ee',source:0});selected=widgets.at(-1).id;widgetList();editor();renderHUD()}
const gpsButton=document.createElement('button');gpsButton.className='primary';gpsButton.textContent='＋ GPS 離線路線';gpsButton.onclick=addGPS;$('#add').after(gpsButton);
addGPS();
