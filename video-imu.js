'use strict';
const videoIMUJobs=[null,null];
function videoIMUReady(s){return s.videoIMU?.status==='ready'&&s.videoIMU.data?.supported&&s.videoIMU.data.samples?.length>=8&&(!s.nativeId||s.videoIMU.id===s.nativeId);}
const videoIMUDescriptors=[
 ['total','g','影片總 G（含重力）'],['dynamic','g','影片合成 G（歸零後）'],['lateral','lateralG','影片橫向 G（歸零後）'],['longitudinal','longitudinalG','影片縱向 G（歸零後）'],
 ['axis0','imuX','相機 X 軸 G'],['axis1','imuY','相機 Y 軸 G'],['axis2','imuZ','相機 Z 軸 G']
];
const channelsBeforeVideoIMU=channelRegistry;
const videoIMUChannelCache=new WeakMap();
channelRegistry=function(s){const base=channelsBeforeVideoIMU(s);if(!videoIMUReady(s))return base;const data=s.videoIMU.data;let channels=videoIMUChannelCache.get(data);if(!channels){channels=videoIMUDescriptors.map(([key,metric,label],i)=>({index:-100-i,header:'Video IMU '+key,occurrence:0,group:'video',metric,label,unit:'G',count:data.samples.length/4,videoKey:key}));videoIMUChannelCache.set(data,channels);}return base.concat(channels);};
const sampleBeforeVideoIMU=sample;
sample=function(s,at){const point=sampleBeforeVideoIMU(s,at);return videoIMUReady(s)?{...(point||{t:at,row:[]}),imuVideoTime:at+s.offset}:point;};
const valueBeforeVideoIMU=widgetValue;
widgetValue=function(w,s,p){const c=selectedChannel(w,s);if(c?.group==='video'){const at=p?.imuVideoTime??(s===sessions[1]?compareTime():t)+s.offset;return videoIMUReady(s)?imuValue(s.videoIMU.data,s.videoIMU.calibration,c.videoKey,at):null;}return valueBeforeVideoIMU(w,s,p);};
function refreshVideoIMU(){sources();widgetList();editor();renderHUD();refreshWorkflow(true);}
function loadVideoIMU(source,id){
 const s=sessions[source];if(!window.apexDesktop?.readVideoIMU||s.nativeId!==id)return;
 if(videoIMUReady(s)&&s.videoIMU.id===id)return;
 if(videoIMUJobs[source]?.id===id)return videoIMUJobs[source].promise;
 const record={id,status:'loading',data:null,calibration:imuCalibration()};s.videoIMU=record;sources();
 const promise=apexDesktop.readVideoIMU(id).then(data=>{if(s.nativeId!==id||s.videoIMU!==record)return;record.status=data?.supported?'ready':'unavailable';record.data=data?.supported?data:null;record.reason=data?.reason;if(data?.supported)refreshVideoIMU();else sources();}).catch(()=>{if(s.nativeId===id&&s.videoIMU===record){record.status='unavailable';record.reason='imu-read-failed';sources();}}).finally(()=>{if(videoIMUJobs[source]?.promise===promise)videoIMUJobs[source]=null;});
 videoIMUJobs[source]={id,promise};return promise;
}
const sourcesBeforeVideoIMU=sources;
sources=function(){sourcesBeforeVideoIMU();$$('.source').forEach((card,i)=>{const state=sessions[i].videoIMU;if(!state||state.id!==sessions[i].nativeId)return;const section=document.createElement('section');section.className='video-imu-status';section.dataset.state=state.status;const title=document.createElement('b');title.textContent='影片 IMU';const detail=document.createElement('small');detail.textContent=state.status==='loading'?'正在背景讀取影片 IMU…':state.status==='ready'?'影片 G 值已可選用；合成與橫／縱向 G 請先歸零。':'此影片尚不支援 IMU 儀表來源；可使用 CSV，或嘗試 IMU 對齊。';section.append(title,detail);const videoName=card.querySelector('[id^="vname"]');if(videoName)videoName.after(section);else card.append(section);});};
function setGInputSource(w,source){
 const s=sessions[w.source],all=channelRegistry(s),schema=widgetInputSchema(w),choose=(metric,key)=>source==='video'?all.find(c=>c.group==='video'&&c.videoKey===key):all.find(c=>c.group==='calc'&&c.metric===metric)||all.find(c=>c.group!=='video'&&c.metric===metric);
 if(schema){for(const[key,,metric]of schema){const c=choose(metric,key==='g'?'dynamic':key==='lateralG'?'lateral':'longitudinal'),input={metric,channelGroup:source==='video'?'video':'calc'};if(c)bindChannel(input,c);else input.disabled=true;(w.inputs??={})[key]=input;}}
 const c=choose(w.metric,w.metric==='lateralG'?'lateral':w.metric==='longitudinalG'?'longitudinal':'dynamic'),max=w.max;
 if(c)bindChannel(w,c);else{w.channelGroup=source==='video'?'video':'calc';if(source==='video')w.channel={header:'Video IMU dynamic',occurrence:0};else delete w.channel;}
 if(max!==undefined)w.max=max;if(source==='video'&&s.videoIMU)s.videoIMU.settingsOpen=true;editor();widgetList();renderHUD();if(source==='video')requestAnimationFrame(()=>$('#editor .video-imu-settings')?.scrollIntoView({block:'nearest'}));
}
function videoFrameForSource(source){const s=sessions[source];return Number.isFinite(s.video?.currentTime)&&s.video.readyState>=1?s.video.currentTime:(source?compareTime():t)+s.offset;}
const editorBeforeVideoIMU=editor;
editor=function(){
 editorBeforeVideoIMU();const w=widgets.find(item=>item.id===selected);if(!w)return;
 const panel=$('[data-composer-page="data"]'),s=sessions[w.source],gWidget=widgetFormat(w)==='single'&&['g','lateralG','longitudinalG'].includes(w.metric);
 if(!panel)return;
 if(gWidget){const group=selectedChannel(w,s)?.group||w.channelGroup,isVideo=widgetInputSchema(w)?Object.values(w.inputs||{}).some(input=>input.channelGroup==='video'):group==='video';const field=document.createElement('label');field.className='field video-g-source';field.innerHTML='G 值來源<select id="g-input-source"><option value="csv">RaceBox／CSV</option><option value="video">影片 IMU</option></select>';field.querySelector('select').value=isVideo?'video':'csv';field.querySelector('[value="video"]').disabled=!videoIMUReady(s);field.querySelector('select').onchange=event=>setGInputSource(w,event.target.value);panel.prepend(field);}
 const usesVideo=gWidget||w.channelGroup==='video'||w.cells?.some(cell=>cell.channelGroup==='video');if(!usesVideo||!videoIMUReady(s))return;
 const section=document.createElement('details');section.className='video-imu-settings';section.open=(w.channelGroup==='video'||Object.values(w.inputs||{}).some(input=>input.channelGroup==='video')||w.cells?.some(cell=>cell.channelGroup==='video'))&&(s.videoIMU.settingsOpen??!s.videoIMU.calibration.zero);section.ontoggle=()=>{s.videoIMU.settingsOpen=section.open;};
 const c=imuCalibration(s.videoIMU.calibration);section.innerHTML='<summary>影片 G 值設定</summary><p class="hint">總 G 包含重力。橫／縱向與合成 G 依相機軸向及歸零值計算，車身傾斜與震動會影響讀值。</p>'+[['lateral','橫向軸'],['longitudinal','縱向軸']].map(([key,label])=>`<label class="field">${label}<select data-imu-axis="${key}">${options([[0,'X'],[1,'Y'],[2,'Z']],c[key+'Axis'])}</select></label><label class="composer-check"><input type="checkbox" data-imu-sign="${key}" ${c[key+'Sign']===-1?'checked':''}>反向</label>`).join('')+'<p class="hint">請在靜止或平穩直行的畫面歸零；不要在過彎或加減速時設定。</p><div class="composer-action-row"><button type="button" data-imu-zero>以目前畫面歸零</button><button type="button" data-imu-reset>清除歸零</button></div><small data-imu-zero-status></small>';
 section.querySelector('[data-imu-zero-status]').textContent=c.zero?'已歸零 · '+format(c.zeroTime):'尚未歸零；橫／縱向與合成 G 顯示「—」。';
 section.querySelectorAll('[data-imu-axis]').forEach(input=>input.onchange=()=>{const key=input.dataset.imuAxis,other=key==='lateral'?'longitudinal':'lateral',before=c[key+'Axis'];c[key+'Axis']=Number(input.value);if(c[other+'Axis']===c[key+'Axis'])c[other+'Axis']=before;s.videoIMU.calibration=imuCalibration(c);editor();renderHUD();});
 section.querySelectorAll('[data-imu-sign]').forEach(input=>input.onchange=()=>{c[input.dataset.imuSign+'Sign']=input.checked?-1:1;s.videoIMU.calibration=imuCalibration(c);renderHUD();});
 section.querySelector('[data-imu-zero]').onclick=()=>{if(playing)$('#play').click();const time=videoFrameForSource(w.source),zero=imuZero(s.videoIMU.data,time);if(!zero){msg('此位置沒有可用的影片 IMU。');return;}s.videoIMU.calibration=imuCalibration({...c,zero,zeroTime:time});editor();renderHUD();};
 section.querySelector('[data-imu-reset]').onclick=()=>{s.videoIMU.calibration=imuCalibration({...c,zero:null,zeroTime:null});editor();renderHUD();};const quickSource=panel.querySelector('.video-g-source');if(quickSource)quickSource.after(section);else panel.prepend(section);
};
const snapshotBeforeVideoIMU=collectExportSnapshot;
collectExportSnapshot=function(){const snapshot=snapshotBeforeVideoIMU(),s=sessions[0];if(s.videoIMU?.id===s.nativeId&&snapshot.widgets.some(w=>w.channelGroup==='video'||Object.values(w.inputs||{}).some(input=>input.channelGroup==='video')||w.cells?.some(cell=>cell.channelGroup==='video')))snapshot.session.videoIMU={id:s.nativeId,calibration:imuCalibration(s.videoIMU.calibration)};return snapshot;};
sources();widgetList();editor();renderHUD();
