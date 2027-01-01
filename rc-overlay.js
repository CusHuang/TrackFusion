'use strict';
// RaceChrono-style overlay gauges (v0.1.154, 簡易 · RaceChrono layout). The user asked for the layout to look exactly
// like their reference frame from a RaceChrono video: dark map box top-left, "Current" lap box top-centre, and a bottom
// row of G circle, throttle / brake arcs, speed, RPM dial, steering scale and a gear box, white condensed numbers.
// Each gauge is one SVG drawn here (designs rc-*), so it scales with the widget width like every other gauge.
// Loaded after every other hud override so these designs are drawn before the generic code sees them.
(function(){
 Object.assign(presetDesigns,{
  'rc-map':{metric:'gps',label:'RaceChrono 賽道圖'},'rc-lap':{metric:'lap',label:'RaceChrono 目前圈'},
  'rc-g':{metric:'g',label:'RaceChrono G 圓盤'},'rc-throttle':{metric:'throttle',label:'RaceChrono 油門弧'},
  'rc-brake':{metric:'brake',label:'RaceChrono 煞車弧'},'rc-speed':{metric:'speed',label:'RaceChrono 車速'},
  'rc-rpm':{metric:'rpm',label:'RaceChrono 轉速錶'},'rc-steering':{metric:'steering',label:'RaceChrono 方向盤刻度'},
  'rc-gear':{metric:'gear',label:'RaceChrono 檔位'}});
 const rad=d=>d*Math.PI/180,fx=n=>+n.toFixed(2);
 // Angle 0 = straight up, clockwise positive (dial convention).
 const polar=(cx,cy,r,deg)=>[fx(cx+r*Math.sin(rad(deg))),fx(cy-r*Math.cos(rad(deg)))];
 function arc(cx,cy,r,from,to){if(to-from<.01)return '';const [x1,y1]=polar(cx,cy,r,from),[x2,y2]=polar(cx,cy,r,to);return `M${x1} ${y1}A${r} ${r} 0 ${to-from>180?1:0} 1 ${x2} ${y2}`;}
 const text=(x,y,size,content,anchor='middle',cls='')=>`<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" class="${cls}">${content}</text>`;
 const shown=v=>v===null||v===undefined||!Number.isFinite(v)?'–':null;
 function root(w,viewBox,body,label){return `<div class="hud rc-hud ${selected===w.id?'selected':''}" data-id="${w.id}" style="left:${w.x}%;top:${w.y}%;width:${w.w}%;--accent:${w.color}" aria-label="${esc(label)}"><svg viewBox="${viewBox}" class="rc-svg" data-literal>${body}</svg></div>`;}
 const value=(w,s,p)=>{const v=widgetValue(w,s,p);return Number.isFinite(v)?v:null;};
 function lapClock(seconds){if(!Number.isFinite(seconds))return '–';if(seconds<60)return seconds.toFixed(2);const m=Math.floor(seconds/60);return m+':'+(seconds-m*60).toFixed(2).padStart(5,'0');}

 const draw={
  'rc-map'(w,s,p,at){
   const route=gpsRoute(s);let body='<rect x="0" y="0" width="160" height="150" rx="7" class="rc-box"/>';
   if(route){const lat=num(s,p,'lat'),lon=num(s,p,'lon'),here=lat!==null&&lon!==null?route.project(lat,lon):null;
    body+=`<g transform="translate(0 15)"><path d="${route.d}" class="rc-track-edge"/><path d="${route.d}" class="rc-track"/>`;
    if(here){let heading=null;const ahead=sample(s,at+.6),la=num(s,ahead,'lat'),lo=num(s,ahead,'lon');if(la!==null&&lo!==null){const next=route.project(la,lo);if(Math.hypot(next[0]-here[0],next[1]-here[1])>.4)heading=Math.atan2(next[0]-here[0],-(next[1]-here[1]))*180/Math.PI;}
     body+=heading===null?`<circle cx="${here[0]}" cy="${here[1]}" r="4.5" class="rc-marker"/>`:`<path d="M0 -8L6 6L0 3L-6 6Z" transform="translate(${here[0]} ${here[1]}) rotate(${fx(heading)})" class="rc-marker"/>`;}
    body+='</g>';}
   return root(w,'0 0 160 150',body,'賽道圖');
  },
  'rc-lap'(w,s,p,at){const info=raceLapInfo(s,at),elapsed=info.elapsed??(p?Math.max(0,at):null);
   return root(w,'0 0 100 44',`<rect x="0" y="0" width="100" height="44" rx="3" class="rc-box"/>${text(5,12.5,10,'Current','start','rc-caption')}${info.elapsed!==null&&info.lap!=='—'?text(5,29,12,esc(info.lap),'start','rc-num'):''}${text(95,38,27,lapClock(elapsed),'end','rc-num')}`,'目前圈');},
  'rc-g'(w,s,p){const lat=presetRead(w,s,p,'lateralG'),lon=presetRead(w,s,p,'longitudinalG');let g=value(w,s,p);if(g===null&&Number.isFinite(lat)&&Number.isFinite(lon))g=Math.hypot(lat,lon);
   const max=w.max||2,R=44,unit=R/max,dot=Number.isFinite(lat)&&Number.isFinite(lon)?(()=>{const x=Math.max(-max,Math.min(max,-lat)),y=Math.max(-max,Math.min(max,lon));return `<circle cx="${fx(50+x*unit)}" cy="${fx(50+y*unit)}" r="5.2" class="rc-g-dot"/>`;})():'';
   return root(w,'0 0 100 100',`<circle cx="50" cy="50" r="${R}" class="rc-ring"/><circle cx="50" cy="50" r="${R/2}" class="rc-ring"/><path d="M4 50H96M50 6V94" class="rc-cross"/>${text(50,9.5,8,max+'G','middle','rc-tick')}${text(50,31.5,8,(max/2)+'G','middle','rc-tick')}${dot}${text(50,98,19,shown(g)??g.toFixed(1),'middle','rc-num')}`,'G 值');},
  'rc-throttle'(w,s,p){return pedal(w,s,p,'Throttle','rc-throttle-arc');},
  'rc-brake'(w,s,p){return pedal(w,s,p,'Brake','rc-brake-arc');},
  'rc-speed'(w,s,p){const v=value(w,s,p);return root(w,'0 0 100 100',`${text(12,24,12.5,'Speed','start','rc-caption')}${text(94,72,38,shown(v)??Math.round(v),'end','rc-num')}${text(94,96,11.5,'km/h','end','rc-caption')}`,'車速');},
  'rc-rpm'(w,s,p){const v=value(w,s,p),max=Math.max(1000,w.max||8000),top=Math.ceil(max/1000),sweep=a=>-135+270*Math.max(0,Math.min(1,a/(top*1000)));let ticks='';
   for(let i=0;i<=top*2;i++){const a=-135+270*i/(top*2),major=i%2===0,[x1,y1]=polar(50,50,46,a),[x2,y2]=polar(50,50,major?38:41.5,a);ticks+=`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${major?'rc-tick-major':'rc-tick-minor'}"/>`;if(major){const [tx,ty]=polar(50,50,30.5,a);ticks+=text(tx,fx(ty+3),8.5,i/2,'middle','rc-tick');}}
   const needle=v===null?'':(()=>{const [x,y]=polar(50,50,42,sweep(v));return `<line x1="50" y1="50" x2="${x}" y2="${y}" class="rc-needle"/>`;})();
   return root(w,'0 0 100 100',`${ticks}${text(50,40,9.5,'rpm','middle','rc-caption')}${needle}<circle cx="50" cy="50" r="2.4" class="rc-hub"/>${text(50,98,17,shown(v)??Math.round(v),'middle','rc-num')}`,'轉速');},
  'rc-steering'(w,s,p){const v=value(w,s,p);let ticks='';
   for(let a=-135;a<=135;a+=15){const major=a%45===0,[x1,y1]=polar(50,52,45,a),[x2,y2]=polar(50,52,major?38:41,a);ticks+=`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${major?'rc-tick-major':'rc-tick-minor'}"/>`;if(major&&Math.abs(a)===45){const [tx,ty]=polar(50,52,31,a);ticks+=text(tx,fx(ty+3),8,'45','middle','rc-tick');}}
   const angle=v===null?0:Math.max(-180,Math.min(180,v)),fill=v===null?'':`<g transform="rotate(${fx(angle)} 50 52)"><path d="M12 52A38 38 0 0 0 88 52Z" class="rc-steer-fill"/><line x1="7" y1="52" x2="93" y2="52" class="rc-steer-line"/></g>`;
   return root(w,'0 0 100 100',`${ticks}${fill}${text(50,62,22,shown(v)??Math.round(v),'middle','rc-num')}${text(50,97,12.5,'Steering','middle','rc-caption')}`,'方向盤');},
  'rc-gear'(w,s,p){const v=value(w,s,p);return root(w,'0 0 100 92',`<rect x="0" y="0" width="100" height="92" rx="3" class="rc-box"/>${text(7,17,12.5,'Gear','start','rc-caption')}${text(84,70,40,v===null?'–':v===0?'N':Math.round(v),'end','rc-num')}`,'檔位');},
 };
 function pedal(w,s,p,label,cls){const v=value(w,s,p),max=w.max||100,ratio=v===null?0:Math.max(0,Math.min(1,v/max));
  return root(w,'0 0 100 100',`<path d="${arc(50,52,39,-135,135)}" class="rc-arc-track"/><path d="${arc(50,52,39,-135,-135+270*ratio)}" class="${cls}"/>${text(50,29,11,'%','middle','rc-caption')}${text(50,63,27,shown(v)??Math.round(v),'middle','rc-num')}${text(50,97,12.5,label,'middle','rc-caption')}`,label);}

 const hudBeforeRaceChrono=hud;
 hud=function(w,at){const fn=draw[w.design];if(!fn)return hudBeforeRaceChrono(w,at);const s=sessions[w.source];return fn(w,s,sample(s,at),at);};
})();
