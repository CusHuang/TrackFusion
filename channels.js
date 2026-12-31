'use strict';
Object.assign(metrics,{imuX:['相機 X 軸 G','G',2],imuY:['相機 Y 軸 G','G',2],imuZ:['相機 Z 軸 G','G',2],oil:['機油溫度','°C',150],lateralG:['橫向 G','G',2],longitudinalG:['縱向 G','G',2],altitude:['海拔','m',1000],bearing:['方向','°',360],distance:['距離','m',10000],raw:['數據','',100],bestlap:['最佳圈速','',600]});
const channelGroups={gps:'RaceBox / GPS',canbus:'CAN Bus',obd:'OBD',calc:'計算值',acc:'加速度計',gyro:'陀螺儀',session:'工作階段',reference:'最佳圈 RCZ',video:'影片 IMU',other:'其他／未確認'};
const registryCache=new WeakMap();
function withReferenceChannels(channels,s){const value=s.referenceLap?.bestLapSeconds;return Number.isFinite(value)&&value>0?[...channels,{index:-1,header:'Best lap * RCZ',occurrence:0,group:'reference',metric:'bestlap',unit:'',label:metrics.bestlap[0],count:1,virtual:'reference-best'}]:channels;}
function identifyGroup(header){const suffix=header.match(/\*\s*([^*]+)$/)?.[1]?.trim().toLowerCase();if(suffix){if(/racebox|^gps$/i.test(suffix))return 'gps';if(/canbus|^can$/.test(suffix))return 'canbus';if(/obd/.test(suffix))return 'obd';if(suffix==='calc')return 'calc';if(suffix==='acc')return 'acc';if(suffix==='gyro')return 'gyro';return 'other'}if(/\bobd\b/i.test(header))return 'obd';if(/^(speed|latitude|longitude|altitude|bearing|satellites|fix type|accuracy|device battery|device update rate)|racebox/i.test(header))return 'gps';if(/^(time|elapsed|session|lap|distance|[xy]-position)/i.test(header))return 'session';return 'other'}
function identifyMetric(header){const extended=extendedTelemetry.identifyHeader(header);if(extended)return extended;if(/^speed\b/i.test(header))return 'speed';if(/\brpm\b|engine speed/i.test(header))return 'rpm';if(/accelerator|throttle/i.test(header))return 'throttle';if(/brake/i.test(header))return 'brake';if(/clutch/i.test(header))return 'clutch';if(/^gear\b/i.test(header))return 'gear';if(/steer/i.test(header))return 'steering';if(/coolant|colant/i.test(header))return 'coolant';if(/intake/i.test(header))return 'intake';if(/oil temperature/i.test(header))return 'oil';if(/combined acceleration/i.test(header))return 'g';if(/lateral acceleration/i.test(header))return 'lateralG';if(/longitudinal acceleration/i.test(header))return 'longitudinalG';if(/^altitude/i.test(header))return 'altitude';if(/^bearing/i.test(header))return 'bearing';if(/^distance/i.test(header))return 'distance';return 'raw'}
function channelRegistry(s){let cached=registryCache.get(s.headers);if(cached)return withReferenceChannels(cached,s);const seen=new Map();cached=s.headers.map((header,index)=>{const occurrence=seen.get(header)||0;seen.set(header,occurrence+1);const group=identifyGroup(header),metric=identifyMetric(header),unit=header.match(/\(([^)]+)\)/)?.[1]||s.units[index]||'',label=metric==='raw'?header.replace(/\s*\*[^*]+$/,'').replace(/\s*\([^)]+\)/g,'').trim():metrics[metric][0];let count=0;for(const row of s.rows){if(row[index]!==''&&row[index]!=null&&Number.isFinite(Number(row[index])))count++}return {index,header,occurrence,group,metric,unit,label,count}}).filter(c=>c.count>0||c.metric!=='raw');registryCache.set(s.headers,cached);return withReferenceChannels(cached,s)}
function defaultChannelGroup(metric){return metric==='bestlap'?'reference':metric==='timedelta'?'timing':/^imu[XYZ]$/.test(metric)?'video':metric==='gps'?'gps':metric==='lap'?'session':'canbus';}
function defaultChannelOrder(metric){return ['canbus','obd',...(['g','lateralG','longitudinalG'].includes(metric)?['calc','acc','gps']:['gps','calc','acc']),'other'];}
function matchingChannel(w,s){
 if(!w||w.disabled||['gps','lap'].includes(w.metric))return null;
 const all=channelRegistry(s),usable=c=>c.count>0||!!c.virtual,exact=w.channel&&all.find(c=>c.header===w.channel.header&&c.occurrence===w.channel.occurrence&&usable(c));
 if(exact)return exact;
 const legacy=w.metric==='raw'&&w.channel?.header?.match(/^RCZ channel (\d+)(?: \[device (\d+), channel \d+\])? \*(CANBUS|OBD)$/i);
 if(legacy){const spec=extendedTelemetry.channelSpec(Number(legacy[1]));if(spec){const candidates=all.filter(c=>usable(c)&&c.group===legacy[3].toLowerCase()&&(c.header===spec.header+' *'+legacy[3].toUpperCase()||c.header.startsWith(spec.header+' [device '))&&(!legacy[2]||c.header.includes('[device '+legacy[2]+',')));if(candidates.length===1)return candidates[0];}}

 if(!w.channel&&(w.metric==='bestlap'||['video','reference'].includes(w.channelGroup)))return all.find(c=>usable(c)&&c.metric===w.metric&&c.group===(w.channelGroup||'reference'))||null;
 // Video axes/zeroed G and RCZ references have distinct meanings; never substitute a CSV channel.
 if(['video','reference'].includes(w.channelGroup)||/^Video IMU |\*\s*RCZ$/i.test(w.channel?.header||''))return null;
 const eligible=all.filter(c=>usable(c)&&!['video','reference'].includes(c.group)&&(w.rate?/device update rate/i.test(c.header):w.metric!=='raw'&&c.metric===w.metric));
 const defaults=defaultChannelOrder(w.metric);
 const score=c=>(c.group===w.channelGroup?1000:0)+(defaults.length-(defaults.indexOf(c.group)<0?defaults.length:defaults.indexOf(c.group)))*10;
 return eligible.sort((a,b)=>score(b)-score(a)||b.count-a.count||a.index-b.index)[0]||null;
}
function explicitChannel(w,s){return matchingChannel(w,s)}
function preferredChannel(w,s){return matchingChannel(w,s)}
function selectedChannel(w,s){return matchingChannel(w,s)}
function bindChannel(w,c){w.metric=c.metric;w.channel={header:c.header,occurrence:c.occurrence};w.channelGroup=c.group;delete w.max;if(c.virtual){w.style='number';delete w.rate}}
widgetValue=function(w,s,p){if(w.metric==='bestlap')return selectedChannel(w,s)?.virtual==='reference-best'?s.referenceLap.bestLapSeconds:null;if(w.metric==='gps'||w.metric==='lap')return num(s,p,w.metric);const channel=selectedChannel(w,s);if(!channel)return w.channel?null:num(s,p,w.metric);if(!p||p.row[channel.index]==null||p.row[channel.index]==='')return null;let n=Number(p.row[channel.index]);if(!Number.isFinite(n))return null;if(w.metric==='speed')n*=channel.unit==='m/s'?3.6:channel.unit==='mph'?1.609344:1;return n};
widgetInfo=function(w,s){const c=selectedChannel(w,s),base=metrics[w.metric];if(!c)return base;const unit=w.metric==='speed'?'km/h':/^(\.C|C|°C)$/i.test(c.unit)?'°C':c.unit;return [c.label,unit,base[2]]};
const unlabelledHud=hud;
hud=function(w,at){let html=unlabelledHud(w,at);if(w.metric==='gps'||w.metric==='lap')return html;const s=sessions[w.source],c=selectedChannel(w,s),label=c?channelGroups[c.group]:w.channel?'來源缺失':'尚未匯入';return html.replace(/(<div class="label">)(.*?)(<\/div>)/,(_,a,b,z)=>a+b+`<span class="sensor-label">${esc(label)}</span>`+z)};
const plainWidgetList=widgetList;
widgetList=function(){plainWidgetList();widgets.forEach(w=>{const button=$(`[data-select="${w.id}"]`);if(!button)return;const c=selectedChannel(w,sessions[w.source]),info=widgetInfo(w,sessions[w.source]);button.textContent=`${w.source?'B':'A'} · ${info[0]}`;if(c){const badge=document.createElement('small');badge.className='sensor-list-label';badge.textContent=channelGroups[c.group];button.append(badge)}})};
const basicEditor=editor;
editor=function(){const initial=widgets.find(w=>w.id===selected);if(initial&&!initial.channel&&!["gps","lap"].includes(initial.metric)){const c=preferredChannel(initial,sessions[initial.source]);if(c)bindChannel(initial,c)}basicEditor();const w=widgets.find(w=>w.id===selected);if(!w)return;const s=sessions[w.source],all=channelRegistry(s),c=selectedChannel(w,s),available=Object.keys(channelGroups).filter(group=>all.some(c=>c.group===group));let group=w.metric==='gps'?'gps':w.metric==='lap'?'session':w.metric==='bestlap'?(c?.group||'reference'):c?.group||w.channelGroup||available[0]||'gps';if(!available.includes(group))available.push(group);const chooser=document.createElement('label');chooser.className='field';chooser.innerHTML=`數據來源<select id="channel-source">${options(available.map(key=>[key,channelGroups[key]]),group)}</select>`;$('#editor').prepend(chooser);
 const picker=$('#metric'),oldMetricHandler=picker.oninput;
 if(!all.length){$('#channel-source').disabled=true;const note=document.createElement('p');note.className='hint channel-note';note.textContent='匯入 CSV 後，依來源列出可用數據。RaceBox / GPS 是依你的設備命名。';$('#editor').append(note);picker.oninput=e=>{delete w.channel;delete w.channelGroup;oldMetricHandler(e)};return}
 const entries=all.filter(c=>c.group===group),choices=entries.map(c=>['column:'+c.index,`${c.label}${c.unit?' · '+c.unit:''}${c.count?'':' · 無資料'}`]);if(group==='gps')choices.push(['utility:gps','GPS 路線']);if(group==='session')choices.push(['utility:lap','經過時間']);const chosen=w.metric==='gps'?'utility:gps':w.metric==='lap'?'utility:lap':c?'column:'+c.index:'';
 picker.innerHTML=options([['','選擇數據'],...choices],chosen);picker.oninput=()=>{if(picker.value.startsWith('column:')){const chosen=all.find(c=>c.index===Number(picker.value.slice(7)));if(chosen)bindChannel(w,chosen)}else if(picker.value.startsWith('utility:')){w.metric=picker.value.slice(8);delete w.channel;delete w.max}w.channelGroup=group;widgetList();editor();renderHUD()};
 $('#channel-source').onchange=e=>{const next=e.target.value,first=all.find(c=>c.group===next);if(first)bindChannel(w,first);else {w.metric=next==='gps'?'gps':'lap';delete w.channel}w.channelGroup=next;widgetList();editor();renderHUD()};
 const sourceInput=$('#source'),baseSourceHandler=sourceInput.oninput;sourceInput.oninput=e=>{baseSourceHandler(e);editor()};
 const note=document.createElement('p');note.className='hint channel-note';note.textContent=w.metric==='bestlap'?(c?c.virtual==='circuit-best'?'CSV · '+s.circuitBest.trackName:'RaceChrono RCZ · '+s.referenceLap.name:'匯入最佳圈 RCZ 後可使用此數據。'):c?c.header:w.channel?'此 CSV 找不到已選來源，儀表顯示「—」。':'選擇此儀表要使用的來源與數據。';note.setAttribute('data-literal',c?'':'false');if(!c)note.removeAttribute('data-literal');$('#editor').append(note);
 if($('#maxval'))$('#maxval').value=w.max||widgetInfo(w,s)[2];
};
function addChannelWidget(source,c){const w={id:nextId++,metric:c.metric,style:['speed','gear'].includes(c.metric)?'number':'bar',source,x:30,y:30,w:22,color:'#42d9ee'};bindChannel(w,c);widgets.push(w);selected=w.id;widgetList();editor();renderHUD()}
const fileSources=sources;
sources=function(){fileSources();$$('.source').forEach((card,i)=>{const all=channelRegistry(sessions[i]);if(!all.length)return;const browser=document.createElement('details');browser.className='channel-browser';browser.innerHTML='<summary>依來源瀏覽數據</summary>'+Object.entries(channelGroups).filter(([key])=>all.some(c=>c.group===key)).map(([key,label])=>`<details><summary>${esc(label)} <span>${all.filter(c=>c.group===key).length}</span></summary>${all.filter(c=>c.group===key).map(c=>`<button data-add-channel="${i}:${c.index}" title="${esc(c.header)}">＋ ${esc(c.label)}${c.unit?` <small>${esc(c.unit)}</small>`:''}</button>`).join('')}</details>`).join('');card.append(browser)});$$('[data-add-channel]').forEach(button=>button.onclick=()=>{const [i,index]=button.dataset.addChannel.split(':').map(Number);const c=channelRegistry(sessions[i]).find(c=>c.index===index);if(c)addChannelWidget(i,c)})};
const sourceAwareLoadCSV=loadCSV;
loadCSV=async function(i,file){await sourceAwareLoadCSV(i,file);const s=sessions[i],gpsSpeed=channelRegistry(s).find(c=>c.group==='gps'&&c.metric==='speed');if(gpsSpeed){s.map.speed=gpsSpeed.index;s.speedUnit=gpsSpeed.unit==='m/s'?'m/s':gpsSpeed.unit==='mph'?'mph':'km/h'}for(const w of widgets.filter(w=>w.source===i&&!w.channel&&!['gps','lap'].includes(w.metric))){const c=preferredChannel(w,s);if(c)bindChannel(w,c)}sources();widgetList();editor();renderHUD()};
sources();widgetList();editor();renderHUD();
// GPS-derived G (v0.1.153): a phone-only RaceChrono session (v1 CSV, or an RCZ without a vehicle-aligned accelerometer)
// has no G columns, so the G gauges stayed empty. When a session has no usable channel for lateral / longitudinal /
// combined G but has GPS speed plus heading (or coordinates), virtual *CALC channels supply them: longitudinal = change
// of speed over ±0.25 s, lateral = speed × change of heading (RaceChrono sign: turning left is positive). Real channels always win.
const gpsGChannels={lateralG:['Lateral acceleration (from GPS) *CALC',-3,'gps-lat'],longitudinalG:['Longitudinal acceleration (from GPS) *CALC',-4,'gps-lon'],g:['Combined acceleration (from GPS) *CALC',-5,'gps-g']};
const gpsGCache=new WeakMap();
function gpsGSource(s,all){const speed=all.find(c=>c.group==='gps'&&c.metric==='speed'&&c.count>0)||all.find(c=>c.metric==='speed'&&c.count>0),bearing=all.find(c=>c.metric==='bearing'&&c.count>0);return speed&&(bearing||(s.map?.lat!=null&&s.map?.lon!=null))?{speed,bearing}:null;}
const channelsBeforeGpsG=channelRegistry;
channelRegistry=function(s){const all=channelsBeforeGpsG(s);if(!s?.points?.length||all.some(c=>c.virtual?.startsWith('gps-')))return all;const source=gpsGSource(s,all);if(!source)return all;const extra=[];for(const[metric,[header,index,virtual]]of Object.entries(gpsGChannels)){if(all.some(c=>c.metric===metric&&c.count>0))continue;extra.push({index,header,occurrence:0,group:'calc',metric,unit:'G',label:metrics[metric][0]+' (GPS)',count:1,virtual});}return extra.length?[...all,...extra]:all;};
function gpsGTable(s){
 const cached=gpsGCache.get(s.points);if(cached)return cached;const table=new Map();gpsGCache.set(s.points,table);
 const source=gpsGSource(s,channelsBeforeGpsG(s));if(!source)return table;
 const pts=s.points,n=pts.length,unit=source.speed.unit,scale=unit==='m/s'?1:/mph/i.test(unit)?.44704:1/3.6;
 const speed=new Float64Array(n),heading=new Float64Array(n),rad=Math.PI/180;
 for(let i=0;i<n;i++){const v=Number(pts[i].row[source.speed.index]);speed[i]=Number.isFinite(v)?v*scale:NaN;
  if(source.bearing){const b=Number(pts[i].row[source.bearing.index]);heading[i]=Number.isFinite(b)?b*rad:NaN;}}
 if(!source.bearing){const lat=i=>Number(pts[i].row[s.map.lat]),lon=i=>Number(pts[i].row[s.map.lon]);for(let i=0;i<n;i++){const a=Math.max(0,i-1),b=Math.min(n-1,i+1),y=(lon(b)-lon(a))*Math.cos(lat(i)*rad),x=lat(b)-lat(a);heading[i]=x||y?Math.atan2(y,x):NaN;}}
 // Unwrap the heading so differences across north (359° → 1°) stay small.
 const unwrapped=new Float64Array(n);let offset=0,prev=NaN;for(let i=0;i<n;i++){let h=heading[i];if(!Number.isFinite(h)){unwrapped[i]=NaN;continue;}if(Number.isFinite(prev)){const d=h+offset-prev;if(d>Math.PI)offset-=2*Math.PI;else if(d<-Math.PI)offset+=2*Math.PI;}unwrapped[i]=h+offset;prev=unwrapped[i];}
 const G=9.80665,half=.25;let lo=0,hi=0;
 for(let i=0;i<n;i++){const t=pts[i].t;while(pts[lo].t<t-half)lo++;if(hi<i)hi=i;while(hi+1<n&&pts[hi+1].t<=t+half)hi++;const dt=pts[hi].t-pts[lo].t;
  if(!(dt>.05)||!Number.isFinite(speed[lo])||!Number.isFinite(speed[hi])||!Number.isFinite(speed[i]))continue;
  const lon=(speed[hi]-speed[lo])/dt/G;let lat=null;
  if(speed[i]>2&&Number.isFinite(unwrapped[hi])&&Number.isFinite(unwrapped[lo]))lat=-speed[i]*(unwrapped[hi]-unwrapped[lo])/dt/G;
  const clamp=v=>v===null||Math.abs(v)>2.5?null:v;table.set(pts[i].row,[clamp(lat),clamp(lon),lat===null?null:clamp(Math.hypot(lat,lon))]);}
 return table;
}
const valueBeforeGpsG=widgetValue;
widgetValue=function(w,s,p){const c=['lateralG','longitudinalG','g'].includes(w?.metric)?selectedChannel(w,s):null;if(!c?.virtual?.startsWith('gps-'))return valueBeforeGpsG(w,s,p);if(!p)return null;const v=gpsGTable(s).get(p.row);if(!v)return null;const r=v[{'gps-lat':0,'gps-lon':1,'gps-g':2}[c.virtual]];return r===null?null:Math.round(r*1000)/1000;};
// Gauges that hide without data (v0.1.153, 簡易 · RaceChrono layout): a widget with hideWithoutData is left out of
// 乾淨預覽 / export when its session has no column for its metric at all (a GPS-only CSV has no RPM, throttle, gear…).
// While editing (乾淨預覽 off) it stays visible so it can be moved. Momentary gaps in a column that exists still show "—".
function widgetHasData(w){const s=sessions[w.source];if(!s?.points?.length)return true;if(w.metric==='lap')return true;if(w.metric==='gps')return s.map?.lat!=null&&s.map?.lon!=null;if(selectedChannel(w,s))return true;const col=s.map?.[w.metric];return col!=null&&channelRegistry(s).some(c=>c.index===col&&c.count>0);}
// Installed after every script ran: later files (presets, sim-hud…) replace hud() and some designs return early.
function installAutoHide(){const hudBeforeAutoHide=hud;hud=function(w,at){if(w.hideWithoutData&&document.getElementById('clean')?.checked&&!widgetHasData(w))return '';return hudBeforeAutoHide(w,at);};}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installAutoHide,{once:true});else setTimeout(installAutoHide,0);
