'use strict';
// Display-only zoom: keep original samples, source bindings and manual ranges.
(()=>{
 let timeSpan=null,valueScale=1;
 const bar=document.createElement('div');bar.className='xy-scale-controls';bar.dataset.literal='';
 bar.innerHTML='<b>Scale</b><label class="xy-scale-x"></label><label class="xy-scale-y"></label><button type="button"></button><small></small>';xyPicker.before(bar);
 const x=document.createElement('input'),y=document.createElement('select');x.type='text';x.value='max';x.maxLength=12;x.placeholder='max / 15';x.id='xy-time-scale';y.id='xy-value-scale';x.setAttribute('aria-label','Time span in seconds or max');y.setAttribute('aria-label','Value scale Y');
 for(const factor of [1,2,4,8,16])y.add(new Option(factor+'×',String(factor)));
 // v0.1.143: quick time-window presets beside the typed span; "custom" mirrors a typed or wheel-zoomed value.
 const PRESETS=['max','60','30','15','10','5','2'],preset=document.createElement('select');preset.id='xy-time-preset';preset.setAttribute('aria-label','Time window preset');
 for(const value of [...PRESETS,'custom'])preset.add(new Option(value,value));
 bar.querySelector('.xy-scale-x').append(preset,x);bar.querySelector('.xy-scale-y').append(y);
 const say=(zh,en)=>document.documentElement.lang==='en'?en:zh;
 let labelLanguage='';function labels(){if(labelLanguage===document.documentElement.lang)return;labelLanguage=document.documentElement.lang;for(const [label,select,text]of [[bar.querySelector('.xy-scale-x'),preset,say('時間範圍 X','Time window X')],[bar.querySelector('.xy-scale-y'),y,say('數值 Y','Values Y')]]){if(label.firstChild!==select)label.firstChild.remove();label.prepend(document.createTextNode(text+' '));}for(const option of preset.options)option.textContent=option.value==='max'?say('全部','All'):option.value==='custom'?say('自訂','Custom'):option.value+' '+say('秒','s');bar.querySelector('button').textContent=say('重設 Scale','Reset Scale');bar.querySelector('small').textContent=say('滾輪：放大／縮小時間範圍（以播放點為中心）· Shift＋滾輪：數值 Y · ←／→：±0.1 秒 · Shift：±1 秒；Y 放大時超出範圍的曲線會裁切。','Wheel: zoom the time window (centred on the playhead) · Shift+wheel: values Y · ← / →: ±0.1s · Shift: ±1s; Y zoom clips values outside its axis.');}
 const originalFrame=xyDisplayFrame;xyDisplayFrame=function(){
  const frame=originalFrame();if(xyScrubFrame)return frame;
  if(timeSpan===null){if(frame.mode==='manual')return frame;const ranges=frame.ranges.map(range=>xyFullRange(range.source));return {...frame,mode:ranges.some(range=>!!playbackLap(sessions[range.source]))?'lap':'full',ranges,builds:ranges,duration:Math.max(.001,...ranges.map(range=>range.end-range.start))};}
  const span=timeSpan,ranges=frame.ranges.map(range=>{
   let center=currentComparisonTime(range.source);if(frame.mode==='manual')center=Math.max(range.start,Math.min(range.end,center));
   return {...range,start:center-span/2,end:center+span/2};
  });
  // Expanded, quantized windows reuse the chart cache during smooth playback.
  const builds=ranges.map(range=>{const center=(range.start+range.end)/2,anchor=Math.floor(center/(span/2))*(span/2);return {...range,start:anchor-span,end:anchor+span*1.5};});
  return {...frame,mode:'follow',ranges,builds,duration:span};
 };
 const originalData=comparisonData;comparisonData=function(){const data=originalData();if(valueScale===1)return data;
  const lanes=data.lanes.map(lane=>{const center=(lane.min+lane.max)/2,half=(lane.max-lane.min)/valueScale/2;return {...lane,min:center-half,max:center+half};});
  return {...data,lanes,speedMax:lanes.find(lane=>lane.unit==='km/h')?.max||data.speedMax};
 };
 function repaint(){finishXYPlayheadDrag(true);xyScrubFrame=null;chartHover=null;xyDataCache=null;xyDisplayCache=null;requestComparisonPaint();}
 x.onchange=()=>{const value=x.value.trim().toLowerCase(),seconds=Number(value);if(value!=='max'&&(!/^\d+(?:\.\d+)?$/.test(value)||!Number.isFinite(seconds)||seconds<.001)){x.setCustomValidity(say('請輸入至少 0.001 秒的數字，或 max。','Enter seconds (at least 0.001) or max.'));x.reportValidity();return;}x.setCustomValidity('');timeSpan=value==='max'?null:seconds;x.value=value;syncPreset();repaint();};x.oninput=()=>x.setCustomValidity('');x.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();x.onchange();if(x.checkValidity())x.blur();}};y.onchange=()=>{valueScale=Number(y.value);repaint();};
 bar.querySelector('button').onclick=()=>{timeSpan=null;valueScale=1;x.value='max';y.value='1';x.setCustomValidity('');syncPreset();repaint();};
 function syncPreset(){const value=timeSpan===null?'max':String(timeSpan);preset.value=PRESETS.includes(value)?value:'custom';}
 function setSpan(seconds){timeSpan=seconds;x.value=seconds===null?'max':String(seconds<10?Math.round(seconds*10)/10:Math.round(seconds));x.setCustomValidity('');syncPreset();repaint();}
 preset.onchange=()=>{if(preset.value==='custom'){syncPreset();x.focus();x.select();return;}setSpan(preset.value==='max'?null:Number(preset.value));};
 // Whole-lap (or manual range) length: zooming out past it returns to "all".
 function fullSpan(){const frame=originalFrame();if(frame.mode==='manual')return frame.duration;return Math.max(.001,...frame.ranges.map(range=>{const full=xyFullRange(range.source);return full.end-full.start;}));}
 // Wheel over the chart zooms the time window around the playhead (the window always follows it); Shift+wheel steps
 // the value scale. Ctrl+wheel is left alone.
 chartCanvas.addEventListener('wheel',event=>{
  if(event.ctrlKey||xyPlayheadDrag)return;const delta=(event.deltaY||event.deltaX)*(event.deltaMode===1?33:event.deltaMode===2?400:1);if(!delta)return;
  event.preventDefault();
  if(event.shiftKey){const steps=[...y.options].map(option=>option.value),index=steps.indexOf(y.value),next=Math.max(0,Math.min(steps.length-1,index+(delta<0?1:-1)));if(next!==index){y.value=steps[next];valueScale=Number(y.value);repaint();}return;}
  const full=fullSpan(),current=Math.min(timeSpan??full,full),next=current*Math.exp(Math.max(-300,Math.min(300,delta))*.002);
  if(next>=full*.98){if(timeSpan!==null)setSpan(null);return;}
  setSpan(Math.max(.5,next));
 },{passive:false});
 document.addEventListener('change',event=>{if(event.target.id==='language')labels();});
 labels();
 bar.title=bar.querySelector('small').textContent;
 new MutationObserver(()=>{labels();bar.title=bar.querySelector('small').textContent;}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 chartCanvas.tabIndex=0;chartCanvas.addEventListener('pointerdown',()=>chartCanvas.focus({preventScroll:true}));
 document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||!['ArrowLeft','ArrowRight'].includes(event.key)||event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return;
  const target=event.target;if(target instanceof Element&&target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="slider"],[role="spinbutton"],[role="combobox"]'))return;
  if(document.querySelector('dialog[open]')||window.apexTimelineScrubbing||xyPlayheadDrag)return;
  if(!(endTime()>minimumTime()))return;
  event.preventDefault();const playback=capturePlaybackSeekState();playing=false;$('#play').textContent='▶ 播放';sessions.forEach(s=>s.video?.pause());
  if(typeof clearCSVAlignmentHold==='function')clearCSVAlignmentHold();
  seekFromLane(0,t+mainVideoOffset()+(event.key==='ArrowLeft'?-1:1)*(event.shiftKey?1:.1));resumePlaybackAfterSeek(playback);requestComparisonPaint();
 });
})();
