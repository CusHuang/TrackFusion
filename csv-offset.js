'use strict';
// CSV placement edits change telemetry alignment, never the displayed video frame.
function pauseForCSVAlignment(){if(!window.csvAlignmentHold){const comparisonTime=compareTime();window.csvAlignmentHold={frames:sessions.map((s,i)=>{const actual=!!s.url&&s.video?.readyState>=1&&Number.isFinite(s.video.currentTime);return {url:s.url,time:actual?s.video.currentTime:(i?comparisonTime:t)+(videoDuration(s)?s.offset:0)}})}}playing=false;$('#play').textContent='▶ 播放';sessions.forEach(s=>s.video?.pause());return window.csvAlignmentHold.frames}
function clearCSVAlignmentHold(){delete window.csvAlignmentHold}
const compareBeforeCSVHold=compareTime;
compareTime=function(){const hold=window.csvAlignmentHold,s=sessions[1];if(hold&&s.url&&videoDuration(s)&&hold.frames[1].url===s.url)return hold.frames[1].time-s.offset;return compareBeforeCSVHold()};
const playAfterCSVEdit=$('#play').onclick;
$('#play').onclick=event=>{clearCSVAlignmentHold();playAfterCSVEdit(event)};
const seekAfterCSVEdit=$('#seek').oninput;
$('#seek').oninput=event=>{clearCSVAlignmentHold();seekAfterCSVEdit(event)};
const seekLaneAfterCSVEdit=seekFromLane;
seekFromLane=function(...args){clearCSVAlignmentHold();return seekLaneAfterCSVEdit(...args)};
const seekChartAfterCSVEdit=seekComparisonData;
seekComparisonData=function(...args){clearCSVAlignmentHold();return seekChartAfterCSVEdit(...args)};
