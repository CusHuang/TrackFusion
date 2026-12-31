'use strict';
// Built-in video-overlay compositions; editable widgets use the normal source bindings and layout storage.
const videoOverlayPresets={
 'overlay-focus':{name:'Focus',color:'#75e0cc',description:['精簡配置：圈時置頂，速度、轉速與踏板留在下緣。','Minimal: timing above; speed, RPM and pedals along the bottom.']},
 'overlay-broadcast':{name:'Broadcast',color:'#fb8077',description:['轉播配置：上方計時列，下方速度／檔位與踏板曲線。','Broadcast: top timing strip, lower speed/gear and pedal traces.']},
 'overlay-club':{name:'Club Sport',color:'#d4e875',description:['傳統賽車儀表：指針轉速、速度圓環、G 值與舵角。','Classic instruments: analog RPM, speed ring, G-force and steering.']},
 'overlay-telemetry':{name:'Telemetry',color:'#83bbff',description:['數據分析：八格車況數據，搭配直立踏板與轉速橫條。','Analysis: eight editable vehicle fields, vertical pedals and RPM bar.']},
 'overlay-night':{name:'Night Run',color:'#ffc46d',description:['夜間配置：暖色數值、低遮蔽背景及三踏板同心圓。','Night: warm readings, subtle backgrounds and concentric pedal rings.']}
};
presetDesigns['overlay-timing']={metric:'lap',label:'精簡計時橫列'};
const overlayTimingHUD=hud;
hud=function(w,at){if(w.design!=='overlay-timing'||w.metric!=='lap')return overlayTimingHUD(w,at);const s=sessions[w.source],state=lapTimingState(s,at),hasLap=state.elapsed!==null,elapsed=hasLap?state.elapsed:(sample(s,at)?Math.max(0,at):null),caption=hasLap?'單圈時間':'資料時間',count=[elapsed,state.bestSeconds,state.delta].filter(Number.isFinite).length;return `<div class="hud ref-widget overlay-timing ${w.id===selected?'selected':''}" data-id="${w.id}" style="left:${w.x}%;top:${w.y}%;width:${w.w}%;--accent:${w.color};--timing-count:${Math.max(1,count)}">${Number.isFinite(elapsed)?`<div class="overlay-time-cell"><span>${caption}</span><b>${format(elapsed)}</b></div>`:''}${Number.isFinite(state.bestSeconds)?`<div class="overlay-time-cell"><span>最佳紀錄</span><b data-best-lap>${format(state.bestSeconds)}</b></div>`:''}${Number.isFinite(state.delta)?`<div class="overlay-time-cell"><span>時間差</span>${lapDeltaMarkup(s,at)}</div>`:''}</div>`;};
function makeVideoOverlayLayout(name,source){
 const preset=videoOverlayPresets[name],s=sessions[source],layout=[],profile=name.slice(8),color=preset.color;
 const binding=(metric)=>{const item={metric,channelGroup:defaultChannelGroup(metric)},channel=preferredChannel(item,s);if(channel)bindChannel(item,channel);return item;};
 function add(role,metric,style,x,y,width,design,title){const w={...makeReferenceWidget(source,metric,style,x,y,width,color,design),overlayProfile:profile,overlayRole:role,overlayBaseWidth:width,appearance:{opacity:100,backgroundOpacity:profile==='night'?12:profile==='telemetry'?55:28,backgroundColor:'#08121e',borderWidth:0,radius:8,titleColor:profile==='night'?'#d5bc97':'#bdcbd6',valueColor:metric==='gps'?color:profile==='night'?'#ffe3b3':'#f5f8fa',unitColor:'#bac7d1',shadow:true}};if(design?.startsWith('race-'))w.theme='race';else delete w.theme;if(metric==='gear')w.appearance.showUnit=false;if(title)w.appearance.title=title;if(!['lap','gps'].includes(metric))Object.assign(w,binding(metric));if(metric==='speed')w.max=240;if(metric==='rpm')w.max=8000;
  if(design?.startsWith('pedals')){w.inputs={throttle:binding('throttle'),brake:binding('brake'),clutch:binding('clutch')};w.pedalColors={throttle:'#82e0ae',brake:'#ff867c',clutch:'#f5d76e'};delete w.appearance.valueColor;}
  if(design==='gplot')w.inputs={g:binding('g'),lateralG:binding('lateralG'),longitudinalG:binding('longitudinalG')};layout.push(w);return w;}
 const map=()=>add('map','gps','number',3,4,13,undefined,'GPS');
 const timer=(x=51,y=4,width=46)=>add('timing','lap','number',x,y,width,'overlay-timing');
 const speed=(x,y,width=19,design)=>add('speed','speed',design?'circle':'number',x,y,width,design,'SPEED');
 const rpm=(x,y,width=40,design)=>add('rpm','rpm',design?'circle':'bar',x,y,width,design,'RPM');
 const gear=(x,y,width=10)=>add('gear','gear','number',x,y,width,undefined,'GEAR');
 const pedals=(x,y,width=20,design='pedals-bars')=>add('pedals','throttle',design==='pedals-rings'?'circle':'number',x,y,width,design,'INPUTS');
 function table(x,y,width,metrics,columns=3){const w=add('data','coolant','number',x,y,width,undefined,'VEHICLE');w.containerFormat='table';w.cellCount=metrics.length;w.columns=columns;w.cells=metrics.map(metric=>({...binding(metric),style:'number',...(metric==='gear'?{unit:''}:{})}));return w;}
 if(profile==='focus'){map();timer();pedals(3,70);gear(66,66);rpm(29,85,44);speed(78,73);}
 if(profile==='broadcast'){map();timer(30,4,40);speed(3,76,16);gear(20,77);rpm(32,82,35);table(32,70,35,['intake','coolant','oil']);pedals(70,78,27,'pedals');add('g','g','circle',85,44,12,'gplot','G FORCE');}
 if(profile==='club'){map();timer(48,4,49);rpm(3,65,19,'needle');speed(78,61,19,'race-speed');table(26,53,48,['intake','coolant','oil']);add('g','g','circle',26,72,13,'gplot','G FORCE');add('steering','steering','circle',45,66,11,'steering','STEERING');gear(45,84);pedals(59,73,16);}
 if(profile==='telemetry'){map();timer(50,4,47);speed(3,55,20);pedals(3,76);add('steering','steering','circle',24,76,11,'steering','STEERING');rpm(37,59,60);table(37,71,60,['speed','rpm','gear','intake','coolant','oil','steering','g'],4);}
 if(profile==='night'){map();timer();speed(4,73,22);rpm(30,87,38);gear(68,84);table(30,72,43,['intake','coolant','oil']);pedals(80,61,17,'pedals-rings');}
 return layout;
}
const referenceBeforeVideoOverlay=applyReferenceLayout;
applyReferenceLayout=function(name,source=0){if(!videoOverlayPresets[name])return referenceBeforeVideoOverlay(name,source);const layout=makeVideoOverlayLayout(name,source);widgets=widgets.filter(w=>w.source!==source).concat(layout);selected=layout[0]?.id;widgetList();editor();renderHUD();queueMicrotask(refreshOverlayPresetDescription);msg('參考版面已套用，可繼續拖曳、縮放與更換來源。');};
for(const [id,preset]of Object.entries(videoOverlayPresets)){const option=document.createElement('option');option.value=id;option.textContent=preset.name;option.setAttribute('data-literal','');$('#reference-layout').append(option);}
const overlayPresetDescription=document.createElement('small');overlayPresetDescription.id='overlay-preset-description';overlayPresetDescription.setAttribute('data-literal','');presetControls.append(overlayPresetDescription);
function refreshOverlayPresetDescription(){const preset=videoOverlayPresets[$('#reference-layout').value],text=preset?preset.description[document.documentElement.lang==='en'?1:0]:'';overlayPresetDescription.hidden=!text;if(overlayPresetDescription.textContent!==text)overlayPresetDescription.textContent=text;}
$('#reference-layout').addEventListener('change',refreshOverlayPresetDescription);let overlayPresetLanguage=document.documentElement.lang;new MutationObserver(()=>{const lang=document.documentElement.lang;if(lang!==overlayPresetLanguage){overlayPresetLanguage=lang;refreshOverlayPresetDescription();}}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
