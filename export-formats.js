'use strict';
function exportSourceSize(video){
 if(!video)return null;
 let width=Number(video.width),height=Number(video.height);
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<2||height<2||width>16384||height>16384)return null;
 const sar=String(video.sampleAspectRatio||video.sample_aspect_ratio||'1:1').split(':').map(Number);
 if(sar.length===2&&sar[0]>0&&sar[1]>0&&sar[0]/sar[1]>=.1&&sar[0]/sar[1]<=10)width*=sar[0]/sar[1];
 const rotation=Number(video.rotation??video.side_data_list?.find(item=>item.rotation!==undefined)?.rotation??video.tags?.rotate)||0;
 if(Math.abs(Math.round(rotation/90))%2===1)[width,height]=[height,width];
 width=Math.max(2,Math.floor(width/2)*2);height=Math.max(2,Math.floor(height/2)*2);
 if(width>16384||height>16384)return null;
 return {width,height};
}
function exportResolutionOptions(video){
 const source=exportSourceSize(video);if(!source)return [];
 const levels=[['4320','8K',7680],['3240','5.7K',5760],['2160','4K',3840],['1520','2.7K',2704],['1440','QHD',2560],['1080','FHD',1920],['720','HD',1280],['480','480p',854]];
 const longest=Math.max(source.width,source.height),standardAspect=Math.abs(longest/Math.min(source.width,source.height)-16/9)<.01,result=[{id:'source',label:'原始解析度',...source}];
 for(const[id,label,edge]of levels){if(edge>longest)continue;const scale=edge/longest;result.push({id,label:standardAspect?label:edge+' px',width:Math.max(2,Math.floor(source.width*scale/2)*2),height:Math.max(2,Math.floor(source.height*scale/2)*2)});}
 return result;
}
function resolveExportResolution(video,resolution='source'){
 const options=exportResolutionOptions(video),id=resolution==null?'source':String(resolution),chosen=options.find(option=>option.id===id);
 if(!chosen)throw Error('輸出解析度無效或超過原始影片。');
 return chosen;
}
function exportSourceFrameRate(video){
 if(!video)return null;
 for(const candidate of [video.frameRate,video.avg_frame_rate,video.r_frame_rate,video.fps]){
  const text=String(candidate??''),parts=text.split('/');if(!/^\d+(?:\.\d+)?(?:\/\d+)?$/.test(text)||parts.length>2)continue;
  const numerator=Number(parts[0]),denominator=Number(parts[1]??1),fps=numerator/denominator;
  if(Number.isFinite(fps)&&fps>0&&fps<=1000&&denominator>0)return {fps,expression:text};
 }
 return null;
}
function exportFrameRateOptions(video){
 const source=exportSourceFrameRate(video);if(!source)return [];
 const result=[{id:'source',label:'原始幀率',...source}],fractional=/\/1001$/.test(source.expression);
 for(const target of [240,120,100,90,60,50,48,30,25,24,15]){
  const expression=fractional&&[240,120,60,30,24].includes(target)?target*1000+'/1001':String(target),fps=exportSourceFrameRate({frameRate:expression}).fps;
  if(fps<=source.fps+.000001)result.push({id:expression,label:'',fps,expression});
 }
 return result;
}
function resolveExportFrameRate(video,selection='source'){
 const chosen=exportFrameRateOptions(video).find(option=>option.id===String(selection??'source'));
 if(!chosen)throw Error('輸出幀率無效或超過原始影片。');
 return chosen;
}
function resolveExportScale(value=1){if(typeof value!=='number'||!Number.isFinite(value)||value<1||value>3)throw Error('影片縮放倍率必須介於 1 與 3。');return value;}
function exportScaleFilter(value=1){const scale=resolveExportScale(value);return scale===1?null:`crop=w='max(2,trunc(iw/${scale}/2)*2)':h='max(2,trunc(ih/${scale}/2)*2)':x='(iw-ow)/2':y='(ih-oh)/2'`;}
function resolveExportCrop(value){if(value==null)return null;if(typeof value!=='object'||Array.isArray(value)||!['x','y','w','h'].every(k=>typeof value[k]==='number'&&Number.isFinite(value[k]))||value.x<0||value.y<0||value.w<.02||value.h<.02||value.x+value.w>1.0000001||value.y+value.h>1.0000001)throw Error('Invalid video crop');return{x:value.x,y:value.y,w:Math.min(value.w,1-value.x),h:Math.min(value.h,1-value.y)};}
function exportCropFilter(value){const r=resolveExportCrop(value);return r?`crop=w='max(2,trunc(iw*${r.w}/2)*2)':h='max(2,trunc(ih*${r.h}/2)*2)':x='trunc(iw*${r.x}/2)*2':y='trunc(ih*${r.y}/2)*2'`:null;}
function exportCropPreview(value){const r=resolveExportCrop(value);if(!r)return{scale:1,x:0,y:0};const scale=1/Math.max(r.w,r.h);return{scale,x:(1-r.w*scale)/2-r.x*scale,y:(1-r.h*scale)/2-r.y*scale};}
if(typeof module!=='undefined')module.exports={exportSourceSize,exportResolutionOptions,resolveExportResolution,exportSourceFrameRate,exportFrameRateOptions,resolveExportFrameRate,resolveExportScale,exportScaleFilter,resolveExportCrop,exportCropFilter,exportCropPreview};
