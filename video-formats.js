'use strict';
function describeVideo(info){
 const v=info.video||{},rate=value=>{if(typeof value==='number')return value;const [a,b=1]=String(value||'0').split('/').map(Number);return b?a/b:0;};
 const fps=rate(v.avg_frame_rate)||rate(v.r_frame_rate)||30,pixelFormat=v.pix_fmt||'',bits=Number(v.bits_per_raw_sample)||Number(pixelFormat.match(/(?:p|gray)(9|10|12|14|16)(?:le|be)?$/i)?.[1])||(/10/.test(v.profile||'')?10:8);
 const hdr=['arib-std-b67','smpte2084'].includes(v.color_transfer),codec=v.codec_name||'',profile=bits>8?2:1,compat=bits>8?4:6,level=Number(v.level)||153;
 const contentType=codec==='hevc'?`video/mp4; codecs="hvc1.${profile}.${compat}.L${level}.B0"`:'video/mp4; codecs="avc1.640033"';
 return {codec,pixelFormat,bits,hdr,fps,frameRate:rate(v.avg_frame_rate)>0?v.avg_frame_rate:rate(v.r_frame_rate)>0?v.r_frame_rate:String(fps),rotation:Number(v.side_data_list?.find(item=>item.rotation!==undefined)?.rotation??v.tags?.rotate)||0,sampleAspectRatio:v.sample_aspect_ratio||'1:1',width:Number(v.width)||1920,height:Number(v.height)||1080,bitrate:Number(v.bit_rate)||50000000,contentType};
}
function directPreviewPolicy(video,capability){
 if(!video||!['h264','hevc'].includes(video.codec)||video.hdr||video.bits>8&&video.codec==='h264'||!/^(yuvj?420p(?:10le)?|nv12|p010le)$/.test(video.pixelFormat))return false;
 if(capability)return capability.supported===true&&capability.smooth===true;
 return video.codec==='h264'&&video.width<=3840&&video.height<=2160&&video.fps<=60;
}
async function canPreviewOriginal(asset){
 const video=asset.videoMetadata;if(!video)return asset.codec==='h264';
 const type=document.createElement('video').canPlayType(video.contentType);if(!type)return false;
 if(navigator.mediaCapabilities?.decodingInfo){
  try{const capability=await Promise.race([navigator.mediaCapabilities.decodingInfo({type:'file',video:{contentType:video.contentType,width:video.width,height:video.height,bitrate:video.bitrate,framerate:video.fps}}),new Promise(resolve=>setTimeout(()=>resolve(null),350))]);return directPreviewPolicy(video,capability);}catch{}
 }
 return directPreviewPolicy(video,null);
}
if(typeof module!=='undefined')module.exports={describeVideo,directPreviewPolicy};
