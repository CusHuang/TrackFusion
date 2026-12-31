'use strict';
// Dual view: GPS map to the right of the A/B screens. Clicking a track position starts both selected laps from that
// same place (time sync anchor in circuit-laps.js), leaving the area below the screens for data comparison.
(function(){
 if(new URLSearchParams(location.search).get('render')==='export')return;
 const SVG='http://www.w3.org/2000/svg';
 const panel=document.createElement('section');panel.id='dual-map';panel.className='dual-map';
 panel.innerHTML='<div class="dual-map-head"><b data-literal></b><button type="button" data-literal data-dual-map-reset></button></div><svg class="dual-map-svg" role="img" preserveAspectRatio="xMidYMid meet"></svg><small class="dual-map-status" data-literal role="status"></small>';
 const title=panel.querySelector('b'),reset=panel.querySelector('[data-dual-map-reset]'),svg=panel.querySelector('svg'),status=panel.querySelector('.dual-map-status');
 let model=null,memo=[];
 const colors=['#40d5e7','#b48cff'];
 function shown(){return dual&&panel.isConnected&&getComputedStyle(panel).display!=='none';}
 function trace(i){
  const s=sessions[i],lap=playbackLap(s);if(!lap)return null;const r=comparisonLapRange(s),out=[];
  for(let n=Math.max(0,r.startIndex||0);n<s.points.length;n++){const p=s.points[n];if(p.t>r.end)break;if(p.t<r.start)continue;const lat=num(s,p,'lat'),lon=num(s,p,'lon');if(!Number.isFinite(lat)||!Number.isFinite(lon)||(lat===0&&lon===0))continue;out.push({t:p.t,lat,lon});}
  return out.length>10?{points:out,start:r.start,end:r.end}:null;
 }
 function build(){
  const sides=[trace(0),trace(1)];if(!sides[0]||!sides[1])return {sides};
  const all=sides.flatMap(side=>side.points),lat0=all.reduce((sum,p)=>sum+p.lat,0)/all.length,k=Math.cos(lat0*Math.PI/180)*111320;
  for(const side of sides)for(const p of side.points){p.x=p.lon*k;p.y=-p.lat*111320;}
  const xs=all.map(p=>p.x),ys=all.map(p=>p.y),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),size=Math.max(maxX-minX,maxY-minY,1),pad=size*.06;
  return {sides,box:[minX-pad,minY-pad,maxX-minX+pad*2,maxY-minY+pad*2],unit:size/100,turns:turnMarkers(k)};
 }
 // v0.1.145: official Lihpao T1–T23 landmarks, the same as the lap comparison map (track-sectors.js lihpaoTurnMarkers):
 // taken from the first selected complete lap whose track name and route match all 23; other tracks get none.
 function turnMarkers(k){
  if(typeof lihpaoTurnMarkers!=='function')return [];
  for(const s of sessions.slice(0,2)){
   const lap=playbackLap(s);if(!lap?.complete||lap.invalid)continue;const lapTrace=timingLapTrace(s,lap),markers=lapTrace?lihpaoTurnMarkers(timingGeometry(lapTrace),s.csvMetadata?.trackName):[];
   if(markers.length)return markers.map(m=>({label:m.label,x:m.lon*k,y:-m.lat*111320}));
  }
  return [];
 }
 // Labels keep a fixed screen size (px / current scale) at any zoom and pick, out of the spots around the landmark, the
 // one that stays in view and covers the least track and no other label (24 spots in three rings); a short leader line points at the turn.
 function drawTurns(vx,vy,vw,vh){
  if(!model.turns?.length)return;const rect=svg.getBoundingClientRect(),scale=rect.width&&rect.height?Math.min(rect.width/vw,rect.height/vh):0;if(!scale)return;
  const px=v=>v/scale,height=px(18),gap=px(12),all=model.sides.flatMap(side=>side.points),step=Math.max(1,Math.ceil(all.length/600)),track=all.filter((_,n)=>n%step===0),placed=[];
  const group=document.createElementNS(SVG,'g');group.setAttribute('class','dual-map-turns');group.dataset.literal='';
  for(const turn of model.turns){
   if(turn.x<vx||turn.x>vx+vw||turn.y<vy||turn.y>vy+vh)continue;
   const width=px(7.6*turn.label.length+10);let best=null;
   for(let n=0;n<24;n++){
    const ring=Math.floor(n/8),angle=n%8*Math.PI/4,r=gap*(1+ring),cx=turn.x+Math.cos(angle)*(r+width/2),cy=turn.y+Math.sin(angle)*(r+height/2),box={x:cx-width/2,y:cy-height/2,width,height};
    if(box.x<vx||box.y<vy||box.x+width>vx+vw||box.y+height>vy+vh)continue;
    let score=ring*3;const m=px(3);
    for(const q of placed)if(box.x<q.x+q.width+m&&box.x+width+m>q.x&&box.y<q.y+q.height+m&&box.y+height+m>q.y)score+=100;
    for(const p of track)if(p.x>box.x-m&&p.x<box.x+width+m&&p.y>box.y-m&&p.y<box.y+height+m)score++;
    if(!best||score<best.score)best={box,score,cx,cy};
   }
   if(!best)continue;placed.push(best.box);
   const g=document.createElementNS(SVG,'g');g.setAttribute('class','dual-map-turn');g.dataset.x=turn.x;g.dataset.y=turn.y;g.dataset.turn=turn.label;
   g.innerHTML=`<title>${turn.label} · ${lapUI('彎號位置參考；點擊從此彎同時起跑','Approximate turn landmark; click to start both here')}</title><line x1="${turn.x}" y1="${turn.y}" x2="${best.cx}" y2="${best.cy}" stroke-width="${px(1)}"/><circle cx="${turn.x}" cy="${turn.y}" r="${px(2.2)}"/><rect x="${best.box.x}" y="${best.box.y}" width="${width}" height="${height}" rx="${px(3)}" stroke-width="${px(1)}"/><text x="${best.cx}" y="${best.cy}" font-size="${px(12)}">${turn.label}</text>`;
   group.append(g);
  }
  svg.append(group);
 }
 function path(points){const step=Math.max(1,Math.floor(points.length/1500));let d='';for(let n=0;n<points.length;n+=step)d+=(n?'L':'M')+points[n].x.toFixed(1)+','+points[n].y.toFixed(1);const last=points.at(-1);return d+'L'+last.x.toFixed(1)+','+last.y.toFixed(1);}
 function at(side,time){const p=side.points;if(time<p[0].t-.5||time>p.at(-1).t+.5)return null;let lo=0,hi=p.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(p[mid].t<time)lo=mid+1;else hi=mid;}const b=p[lo],a=p[Math.max(0,lo-1)];if(b===a||b.t===a.t)return b;const f=Math.max(0,Math.min(1,(time-a.t)/(b.t-a.t)));return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};}
 // Wheel zoom around the pointer, drag to pan while zoomed, double-click to reset. Line widths and dots keep their
 // on-screen size (unit / zoom). Rebuilding the traces resets the zoom.
 const zoom={z:1,cx:0,cy:0};let pan=null,suppressClickUntil=0;
 function view(){const [x,y,w,h]=model.box;if(zoom.z<=1)return [x,y,w,h];const vw=w/zoom.z,vh=h/zoom.z;zoom.cx=Math.max(x+vw/2,Math.min(x+w-vw/2,zoom.cx));zoom.cy=Math.max(y+vh/2,Math.min(y+h-vh/2,zoom.cy));return [zoom.cx-vw/2,zoom.cy-vh/2,vw,vh];}
 function draw(){
  svg.replaceChildren();if(!model?.box)return;const [x,y,w,h]=view(),u=model.unit/zoom.z;svg.setAttribute('viewBox',`${x} ${y} ${w} ${h}`);
  model.sides.forEach((side,i)=>{const line=document.createElementNS(SVG,'path');line.setAttribute('d',path(side.points));line.setAttribute('class','dual-map-line dual-map-line-'+(i?'b':'a'));line.setAttribute('stroke',colors[i]);line.setAttribute('stroke-width',String(u*(i?.9:1.4)));if(i)line.setAttribute('stroke-dasharray',`${u*2} ${u*1.5}`);svg.append(line);});
  drawTurns(x,y,w,h);
  const startA=model.sides[0].points[0],flag=document.createElementNS(SVG,'rect');flag.setAttribute('x',startA.x-u*1.2);flag.setAttribute('y',startA.y-u*1.2);flag.setAttribute('width',u*2.4);flag.setAttribute('height',u*2.4);flag.setAttribute('class','dual-map-start');svg.append(flag);
  const anchor=document.createElementNS(SVG,'circle');anchor.setAttribute('class','dual-map-anchor');anchor.setAttribute('r',u*2.6);anchor.setAttribute('stroke-width',u*.7);svg.append(anchor);
  for(let i=0;i<2;i++){const dot=document.createElementNS(SVG,'circle');dot.setAttribute('class','dual-map-dot');dot.setAttribute('r',u*1.9);dot.setAttribute('fill',colors[i]);dot.setAttribute('stroke-width',u*.5);svg.append(dot);}
 }
 function position(){
  if(!model?.box)return;const [anchorNode,dotA,dotB]=[...svg.querySelectorAll('.dual-map-anchor,.dual-map-dot')];
  [[dotA,at(model.sides[0],t)],[dotB,at(model.sides[1],compareTime())]].forEach(([node,p])=>{if(!node)return;node.style.display=p?'':'none';if(p){node.setAttribute('cx',p.x);node.setAttribute('cy',p.y);}});
  const anchor=activeDualAnchor(),p=anchor&&at(model.sides[0],anchor.a);anchorNode.style.display=p?'':'none';if(p){anchorNode.setAttribute('cx',p.x);anchorNode.setAttribute('cy',p.y);}
 }
 // Text changes wake the i18n observer, so write only real changes (this runs with every HUD paint).
 function setText(node,value){if(node.textContent!==value)node.textContent=value;}
 function texts(){
  setText(title,lapUI('GPS 同步起點','GPS sync point'));setText(reset,lapUI('回到圈起點同步','Sync from lap start'));
  const anchor=activeDualAnchor();reset.disabled=!anchor;
  if(!model?.box){setText(status,!playbackLap(sessions[0])||!playbackLap(sessions[1])?lapUI('左右各選一個單圈後，點地圖位置，兩邊從同一個位置同時起跑。','Select a lap for each view, then click the map to start both from that position.'):lapUI('所選單圈缺少 GPS 座標。','The selected laps have no GPS coordinates.'));return;}
  if($('#sync').value==='gps'){setText(status,lapUI('比較同步為 GPS 位置：點地圖跳到該位置。','GPS position sync: click the map to seek there.'));return;}
  setText(status,anchor?lapUI('同時起跑：A 圈內 ','Both start: A lap ')+format(Math.max(0,anchor.a-model.sides[0].start))+' · B '+lapUI('圈內 ','lap ')+format(Math.max(0,anchor.b-model.sides[1].start)):lapUI('點地圖上的位置，A／B 從同一個位置同時起跑。滾輪縮放，雙擊還原。','Click a track position to start A and B together from there. Wheel to zoom, double-click to reset.'));
 }
 function refresh(){
  if(!dual)return;const key=[sessions[0].points,sessions[1].points,sessions[0].playbackLapId,sessions[1].playbackLapId,sessions[0].offset,sessions[1].offset,lapComparisonDataOnly()];
  if(key.some((v,i)=>v!==memo[i])){memo=key;model=build();zoom.z=1;draw();}
  position();texts();
 }
 // Same-position match for B: nearest point at a similar lap fraction, so the start/finish area cannot pick the wrong end.
 function nearest(points,x,y,filter){let best=null,dist=Infinity;for(const p of points){if(filter&&!filter(p))continue;const d=(p.x-x)**2+(p.y-y)**2;if(d<dist){dist=d;best=p;}}return best;}
 const toSVG=(event,ctm=svg.getScreenCTM())=>{if(!ctm)return null;const pt=svg.createSVGPoint();pt.x=event.clientX;pt.y=event.clientY;return pt.matrixTransform(ctm.inverse());};
 function rezoom(){draw();position();}
 // Turn labels are sized in screen pixels, so a resized map (stacked / row layout, window size) redraws them.
 let drawnSize='';new ResizeObserver(()=>{const r=svg.getBoundingClientRect(),size=Math.round(r.width)+'x'+Math.round(r.height);if(size===drawnSize)return;drawnSize=size;if(dual&&model?.turns?.length)rezoom();}).observe(svg);
 svg.addEventListener('wheel',event=>{
  if(!model?.box)return;event.preventDefault();const q=toSVG(event);if(!q)return;const [,,w,h]=view(),next=Math.max(1,Math.min(12,zoom.z*Math.exp(-event.deltaY*.0015)));if(Math.abs(next-zoom.z)<1e-6)return;
  const [vx,vy]=view(),fx=(q.x-vx)/w,fy=(q.y-vy)/h,[bx,by,bw,bh]=model.box,nw=bw/next,nh=bh/next;zoom.z=next;zoom.cx=q.x-fx*nw+nw/2;zoom.cy=q.y-fy*nh+nh/2;rezoom();
 },{passive:false});
 svg.addEventListener('pointerdown',event=>{if(event.button!==0||zoom.z<=1||!model?.box)return;const ctm=svg.getScreenCTM();if(!ctm)return;const q=toSVG(event,ctm);pan={pointer:event.pointerId,ctm,x:q.x,y:q.y,cx:zoom.cx,cy:zoom.cy,moved:false};});
 svg.addEventListener('pointermove',event=>{const g=pan;if(!g||g.pointer!==event.pointerId)return;const q=toSVG(event,g.ctm),dx=q.x-g.x,dy=q.y-g.y;if(!g.moved){if(Math.hypot(dx,dy)*zoom.z<model.unit*1.5)return;g.moved=true;svg.classList.add('panning');try{svg.setPointerCapture(event.pointerId);}catch{}}zoom.cx=g.cx-dx;zoom.cy=g.cy-dy;rezoom();});
 const endPan=event=>{const g=pan;if(!g||event.pointerId!==g.pointer)return;pan=null;svg.classList.remove('panning');if(g.moved)suppressClickUntil=performance.now()+250;};
 svg.addEventListener('pointerup',endPan);svg.addEventListener('pointercancel',endPan);
 svg.addEventListener('dblclick',()=>{if(zoom.z>1){zoom.z=1;rezoom();}});
 svg.addEventListener('click',event=>{
  if(!model?.box||performance.now()<suppressClickUntil)return;const ctm=svg.getScreenCTM();if(!ctm)return;const pt=svg.createSVGPoint();pt.x=event.clientX;pt.y=event.clientY;const label=event.target.closest?.('.dual-map-turn'),q=label?{x:Number(label.dataset.x),y:Number(label.dataset.y)}:pt.matrixTransform(ctm.inverse());
  const [A,B]=model.sides,a=nearest(A.points,q.x,q.y);if(!a)return;const fa=(a.t-A.start)/Math.max(.001,A.end-A.start),span=Math.max(.001,B.end-B.start);
  const b=nearest(B.points,a.x,a.y,p=>Math.abs((p.t-B.start)/span-fa)<=.2)||nearest(B.points,a.x,a.y);if(!b)return;
  playing=false;$('#play').textContent='▶ 播放';sessions.forEach(s=>s.video?.pause());clearCSVAlignmentHold();
  dualSyncAnchor=$('#sync').value==='time'?{a:a.t,b:b.t,aLap:sessions[0].playbackLapId,bLap:sessions[1].playbackLapId,aPoints:sessions[0].points,bPoints:sessions[1].points}:null;
  updateRange();seekFromLane(0,a.t+sessions[0].offset);syncVideos(true);renderHUD();updateClock();refresh();
 });
 reset.onclick=()=>{dualSyncAnchor=null;updateRange();syncVideos(true);renderHUD();updateClock();refresh();};
 // Dual view starts with the XY data comparison collapsed (panels.js); the user opens it when needed.
 const screensBeforeDualMap=screens;screens=function(...args){const result=screensBeforeDualMap(...args);document.body.classList.toggle('dual-map-view',!!dual);if(dual)$('#screens').append(panel);else panel.remove();memo=[];refresh();fitPreviews();return result;};
 // v0.1.143: A above B in one column with the map filling the width to their right (#screens.dual-stacked). When the
 // height is short (e.g. the XY comparison is open) and stacking would make the previews clearly smaller than the old
 // side-by-side row, the row layout (A | B | map) is used instead.
 const fitBeforeDualMap=fitPreviews;fitPreviews=function(){
  const container=$('#screens');
  if(!shown()){container.classList.remove('dual-stacked');return fitBeforeDualMap();}
  const r=container.getBoundingClientRect(),children=[...container.querySelectorAll('.screen')],gap=12,ratios=children.map((_,i)=>{const size=exportSourceSize(sessions[i]?.videoMetadata);return size?size.width/size.height:16/9;});
  const rowMap=Math.round(Math.min(Math.max(220,r.width*.24),420)),rowAvail=Math.max(1,r.width-rowMap-gap*children.length),row=ratios.map(q=>Math.max(1,Math.min(rowAvail/children.length,r.height*q)));
  const columnHeight=(r.height-gap*(children.length-1))/children.length,stackMax=Math.max(1,r.width-260-gap),stack=ratios.map(q=>Math.max(1,Math.min(stackMax,columnHeight*q)));
  const stacked=children.length>1&&Math.min(...stack)>=Math.min(...row)*.9;
  container.classList.toggle('dual-stacked',stacked);
  const widths=stacked?stack:row;let height=0;
  children.forEach((screen,i)=>{const w=widths[i];screen.style.aspectRatio=String(ratios[i]);screen.style.width=w+'px';screen.style.height=(w/ratios[i])+'px';height=stacked?height+w/ratios[i]+(i?gap:0):Math.max(height,w/ratios[i]);});
  const mapWidth=stacked?Math.round(Math.max(260,Math.min(r.width-Math.max(...stack)-gap,height*1.5))):rowMap;
  panel.style.width=mapWidth+'px';panel.style.height=Math.max(160,height)+'px';
 };
 const hudBeforeDualMap=renderHUD;renderHUD=function(...args){const result=hudBeforeDualMap(...args);if(dual)refresh();return result;};
 $('#sync').addEventListener('change',()=>{refresh();});
 // Dual view: the CSV overview spans only each side's selected lap, not the whole recording. An imported B RCZ
 // reference in lap comparison keeps its own trace clock (track-sectors.js).
 const overviewBeforeDualMap=comparisonOverviewBounds;comparisonOverviewBounds=function(s){
  if(!dual||!playbackLap(s)||s===sessions[1]&&s.referenceLap&&document.body.classList.contains('gps-sector-mode'))return overviewBeforeDualMap(s);
  const r=comparisonLapRange(s);return {...overviewBeforeDualMap(s),start:r.start,end:r.end,duration:Math.max(0,r.end-r.start)};
 };
 if(dual){$('#screens').append(panel);document.body.classList.add('dual-map-view');refresh();}
})();
