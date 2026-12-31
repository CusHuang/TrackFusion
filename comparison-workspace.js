'use strict';
// Keep the comparison chart outside the scrollable alignment dock.
firstSummary.hidden=true;
telemetryPanel.querySelector(':scope>summary').textContent='數據 XY 比較';
$('#sources').before($('#syncrow'));panelWorkspace.append(telemetryPanel,$('#message'));
const comparisonHelp=telemetryPanel.querySelector('.comparison-help');if(comparisonHelp)comparisonSettings.append(comparisonHelp);
let independentComparison=false,sharedComparisonBusy=false;
let comparisonModeRevision=0;
document.addEventListener('click',event=>{if(event.target.closest?.('#single,#dual,#gps-sectors-mode'))comparisonModeRevision++;},true);
function sharedComparisonAvailable(){return !!sessions[0].points.length&&availableVideoLaps(sessions[0]).length>1;}
function isSharedComparison(){return sessions[1].points===sessions[0].points&&sessions[0].points.length>0&&sessions[1].url===sessions[0].url;}
async function useSharedComparison(lapId){if(sharedComparisonBusy||!sharedComparisonAvailable())return false;const gps=document.body.classList.contains('gps-sector-mode'),revision=comparisonModeRevision;sharedComparisonBusy=true;try{await compareSessionLaps(()=>comparisonModeRevision===revision);if(!isSharedComparison()||comparisonModeRevision!==revision)return false;independentComparison=false;if(lapId)selectPlaybackLap(1,lapId);sources();if(gps)window.dispatchEvent(new Event('trackfusion-shared-gps'));return true;}catch(error){msg(error.message);return false;}finally{sharedComparisonBusy=false;}}
function renderComparisonWorkspace(){
 const cards=$$('#sources>.source'),circuit=cards[0]?.querySelector('.circuit-laps')||$('#sources>.lap-selection-card .circuit-laps');
 document.body.classList.toggle('comparison-workspace',dual||!!circuit);document.body.dataset.sharedComparison=String(dual&&isSharedComparison()&&!independentComparison);
 if(!dual){if(circuit){let side=$('#sources>.lap-selection-card');if(!side){side=document.createElement('section');side.className='lap-selection-card';const title=document.createElement('b');title.textContent='單圈選擇';side.append(title);$('#sources').append(side);}if(circuit.parentElement!==side)side.append(circuit);const label=circuit.querySelector('[data-playback-lap]')?.parentElement;if(label?.firstChild?.nodeType===Node.TEXT_NODE)label.firstChild.textContent='左畫面單圈';if(sharedComparisonAvailable()&&!side.querySelector('[data-side-right-lap]')){const picker=document.createElement('label');picker.className='field';picker.innerHTML='右畫面單圈<select data-side-right-lap>'+options([['','選擇單圈'],...availableVideoLaps(sessions[0]).map(l=>[l.id,'Lap '+l.number+' · '+format(l.duration)+lapVideoLabel(sessions[0],l)])],'')+'</select>';side.append(picker);picker.querySelector('select').onchange=e=>useSharedComparison(e.target.value);}}return;}
 for(const card of cards){const circuit=card.querySelector('.circuit-laps');if(circuit)card.children[0].after(circuit);}
 const b=cards[1];if(!b||!sharedComparisonAvailable())return;
 const shared=isSharedComparison()&&!independentComparison,empty=!independentComparison&&!sessions[1].url&&!sessions[1].points.length&&!sessions[1].referenceLap;
 const choice=document.createElement('label');choice.className='field comparison-media-mode';choice.innerHTML='B 素材<select id="comparison-media-mode">'+options([['shared','使用 A 的素材'],['independent','匯入另一份素材']],shared||empty?'shared':'independent')+'</select>';
 if(shared||empty){const header=b.firstElementChild,circuit=b.querySelector('.circuit-laps');b.replaceChildren(header,choice);const note=document.createElement('small');note.textContent='左右畫面共用 A 的影片與 CSV，各自選擇單圈。';b.append(note);if(circuit)b.append(circuit);else{const picker=document.createElement('label');picker.className='field';picker.innerHTML='右畫面單圈<select id="shared-right-lap">'+options([['','選擇單圈'],...availableVideoLaps(sessions[0]).map(l=>[l.id,'Lap '+l.number+' · '+format(l.duration)+lapVideoLabel(sessions[0],l)])],'')+'</select>';b.append(picker);picker.querySelector('select').onchange=e=>useSharedComparison(e.target.value);}}
 else b.firstElementChild.after(choice);
 choice.querySelector('select').onchange=event=>{if(event.target.value==='shared')useSharedComparison();else{independentComparison=true;sources();}};
 for(const[i,card]of cards.entries()){const label=card.querySelector('[data-playback-lap]')?.parentElement;if(label&&label.firstChild?.nodeType===Node.TEXT_NODE)label.firstChild.textContent=i?'右畫面單圈':'左畫面單圈';}
}
const sourcesBeforeComparisonWorkspace=sources;sources=function(){sourcesBeforeComparisonWorkspace();renderComparisonWorkspace();};
const modeBeforeComparisonWorkspace=setMode;setMode=function(value){modeBeforeComparisonWorkspace(value);renderComparisonWorkspace();};
$('#dual').onclick=async()=>{if(sharedComparisonAvailable()&&!sessions[1].url&&!sessions[1].points.length&&!sessions[1].referenceLap)await useSharedComparison();else setMode(true);};
const panelsBeforeComparisonWorkspace=renderPanelState;renderPanelState=function(...args){panelsBeforeComparisonWorkspace(...args);telemetryPanel.hidden=!!focusSnapshot||!!alignmentModeSnapshot;};
const modeToggleBeforeComparisonWorkspace=toggleAlignmentMode;toggleAlignmentMode=function(...args){const result=modeToggleBeforeComparisonWorkspace(...args);telemetryPanel.hidden=!!focusSnapshot||!!alignmentModeSnapshot;return result;};
telemetryPanel.addEventListener('toggle',()=>{if(telemetryPanel.open&&!telemetryPanel.hidden)requestAnimationFrame(()=>{if(!document.body.classList.contains('gps-sector-mode'))telemetryPanel.scrollIntoView({block:'nearest'});renderComparison();});});
new ResizeObserver(()=>{if(telemetryPanel.open&&!telemetryPanel.hidden&&!document.body.classList.contains('gps-sector-mode'))requestAnimationFrame(()=>telemetryPanel.scrollIntoView({block:'nearest'}));}).observe(panelWorkspace);
renderComparisonWorkspace();renderPanelState();
