'use strict';
function timingSourceTime(s){return s===sessions[1]?compareTime():s===sessions[0]?t:0;}
function formatLapDelta(value){if(value===null)return '';const number=Math.abs(value)<.005?0:value;return (number>=0?'+':'')+number.toFixed(2);}
function lapDeltaMarkup(s,at){const value=lapTimingState(s,at).delta;return `<b data-lap-delta class="${value===null?'':value>.005?'delta-slower':value<-.005?'delta-faster':''}">${formatLapDelta(value)}</b>`;}
referenceBestTime=function(s,at=timingSourceTime(s)){return lapTimingState(s,at).bestSeconds;};
referenceLapTime=function(s,at){return lapTimingState(s,at).elapsed;};
raceLapInfo=function(s,at){const state=lapTimingState(s,at),p=sample(s,at),col=s.headers.findIndex(h=>/^Lap #$/i.test(h));return {elapsed:state.elapsed,lap:state.current?.number??(col>=0&&p?.row[col]?p.row[col]:'—'),count:availableVideoLaps(s).length||null,last:state.previous?.duration??null};};
channelGroups.timing='單圈計時';metrics.timedelta=['時間差','s',10];
const channelsBeforeLapTiming=channelRegistry;
channelRegistry=function(s){const all=channelsBeforeLapTiming(s);return s.lapAnalysis?.laps.length?[...all,{index:-3,header:'Best completed lap * TIMING',occurrence:0,group:'timing',metric:'bestlap',unit:'',label:'最佳圈速',count:1,virtual:'lap-best'},{index:-4,header:'Lap delta * TIMING',occurrence:0,group:'timing',metric:'timedelta',unit:'s',label:'時間差',count:1,virtual:'lap-delta'}]:all;};
const preferredBeforeLapTiming=preferredChannel;
preferredChannel=function(w,s){if(w.metric==='timedelta')return channelRegistry(s).find(c=>c.virtual==='lap-delta')||null;if(w.metric==='bestlap'&&!s.referenceLap)return channelRegistry(s).find(c=>c.virtual==='lap-best')||preferredBeforeLapTiming(w,s);return preferredBeforeLapTiming(w,s);};
const valuesBeforeLapTiming=widgetValue;
widgetValue=function(w,s,p){const c=selectedChannel(w,s);if(c?.virtual==='lap-best'||c?.virtual==='lap-delta'||c?.virtual==='circuit-best'){const state=lapTimingState(s,s===sessions[0]||s===sessions[1]?timingSourceTime(s):p?.t||0);return c.virtual==='lap-delta'?state.delta:state.bestSeconds;}return valuesBeforeLapTiming(w,s,p);};
const textBeforeLapTiming=metricText;
metricText=function(metric,value,precision=0){return metric==='timedelta'?(value===null?'—':formatLapDelta(value)):textBeforeLapTiming(metric,value,precision);};
function refreshTimingCards(){
 $$('.source').forEach((card,i)=>{const s=sessions[i],state=lapTimingState(s,timingSourceTime(s));let best=card.querySelector('.circuit-best');if(s.lapAnalysis?.laps.length){if(!best){best=document.createElement('div');best.className='circuit-best';best.innerHTML='<span></span><strong data-literal></strong>';card.querySelector('.circuit-laps')?.append(best);}const label=best.querySelector('span'),reading=best.querySelector('strong'),caption=s.referenceLap?lapUI('參考最佳圈','Reference best lap'):lapUI('本次最佳圈','Session best lap'),value=state.bestSeconds===null?'':format(state.bestSeconds);if(label.textContent!==caption)label.textContent=caption;if(reading.textContent!==value)reading.textContent=value;}
  const ref=card.querySelector('.reference-import');if(ref){let hint=ref.querySelector('[data-reference-trace]');if(!hint){hint=document.createElement('small');hint.dataset.referenceTrace='';ref.append(hint);}const detail=s.referenceLap?(s.referenceLap.trace?lapUI('最佳圈軌跡已載入，可比較同位置時間差。','Reference trace loaded. Position-based time delta is available.'):lapUI('缺少最佳圈 GPS 軌跡，時間差留白；可重新匯入原始 RCZ。','Reference GPS trace is missing. Delta remains blank; reimport the original RCZ.')):'';if(hint.textContent!==detail)hint.textContent=detail;}
  let status=card.querySelector('[data-lap-delta-status]');const unavailable=s.points.length&&s.referenceLap&&!s.lapAnalysis?.laps.length?'missing-laps':state.reason;
  const reasons={'missing-laps':['CSV 沒有可確認的圈次起點，時間差留白。','CSV has no confirmed lap start; delta stays blank.'],'partial-start':['此圈缺少起點，無法計算時間差。','This lap is missing its start; delta stays blank.'],'different-track':['參考圈與目前 CSV 場地不同，時間差留白。','The reference and CSV track names differ; delta stays blank.'],'different-start':['參考圈與目前單圈起點不吻合。','Reference and current lap starts do not match.'],'gps-gap':['此段 GPS 中斷，時間差暫留白。','GPS is interrupted here; delta stays blank.'],'gps-mismatch':['此段 GPS 無法可靠比對，時間差暫留白。','GPS cannot be matched reliably here; delta stays blank.'],'ambiguous-position':['此位置比對不確定，時間差暫留白。','Position matching is ambiguous here; delta stays blank.'],'missing-current-gps':['目前單圈缺少 GPS，無法計算同位置時間差。','The current lap has no GPS; position delta is unavailable.']};
  const message=reasons[unavailable]?lapUI(...reasons[unavailable]):'';if(message&&!status){status=document.createElement('small');status.dataset.lapDeltaStatus='';(card.querySelector('.circuit-laps')||card).append(status);}if(status){status.hidden=!message;if(status.textContent!==message)status.textContent=message;}
 });
}
const sourcesBeforeLapTiming=sources;sources=function(){sourcesBeforeLapTiming();refreshTimingCards();};
const clockBeforeLapTiming=updateClock;updateClock=function(){clockBeforeLapTiming();refreshTimingCards();};
sources();widgetList();editor();renderHUD();
