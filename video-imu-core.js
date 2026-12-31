'use strict';
function imuCalibration(value){
 const v=value||{},axis=x=>Number.isInteger(x)&&x>=0&&x<=2;
 const lateralAxis=axis(v.lateralAxis)?v.lateralAxis:0,longitudinalAxis=axis(v.longitudinalAxis)&&v.longitudinalAxis!==lateralAxis?v.longitudinalAxis:lateralAxis===2?0:2;
 const zero=Array.isArray(v.zero)&&v.zero.length===3&&v.zero.every(x=>Number.isFinite(x)&&Math.abs(x)<=256)?v.zero.slice():null;
 return {lateralAxis,longitudinalAxis,lateralSign:v.lateralSign===-1?-1:1,longitudinalSign:v.longitudinalSign===-1?-1:1,zero,zeroTime:Number.isFinite(v.zeroTime)?v.zeroTime:null};
}
function imuSample(data,time){
 const a=data?.samples,n=a?.length/4;if(!Number.isInteger(n)||n<2||!Number.isFinite(time)||time<a[0]||time>a[(n-1)*4])return null;
 let lo=0,hi=n-1;while(lo+1<hi){const mid=(lo+hi)>>1;if(a[mid*4]<=time)lo=mid;else hi=mid;}
 const start=lo*4,end=hi*4,dt=a[end]-a[start];if(dt<=0||dt>.1)return null;const r=(time-a[start])/dt;
 return [1,2,3].map(k=>a[start+k]+(a[end+k]-a[start+k])*r);
}
function imuZero(data,time){
 const a=data?.samples;if(!imuSample(data,time))return null;const sum=[0,0,0];let count=0;
 for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-time)<=.15){for(let k=0;k<3;k++)sum[k]+=a[i+k+1];count++;}
 return count?sum.map(x=>x/count):null;
}
function imuValue(data,calibration,key,time){
 const a=imuSample(data,time);if(!a)return null;
 if(key==='total')return Math.hypot(...a);
 if(/^axis[012]$/.test(key))return a[Number(key.at(-1))];
 const c=imuCalibration(calibration);if(!c.zero)return null;
 const lateral=(a[c.lateralAxis]-c.zero[c.lateralAxis])*c.lateralSign,longitudinal=(a[c.longitudinalAxis]-c.zero[c.longitudinalAxis])*c.longitudinalSign;
 return key==='lateral'?lateral:key==='longitudinal'?longitudinal:key==='dynamic'?Math.hypot(lateral,longitudinal):null;
}
if(typeof module!=='undefined')module.exports={imuCalibration,imuSample,imuZero,imuValue};
