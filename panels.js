'use strict';
const panelMain=document.querySelector('main'),panelWorkspace=$('.workspace');
let panelState={left:false,right:false,bottom:false},focusSnapshot=null;
try{const saved=JSON.parse(localStorage.getItem('apex.panels')||'{}');for(const key of Object.keys(panelState))panelState[key]=saved[key]===true}catch{}
const panelButtons={};
for(const [key,element,title]of [['left',document.querySelector('main > aside'),'素材'],['right',$('.inspector'),'儀表與設定']]){
 element.classList.add('collapsible-panel');element.dataset.panel=key;
 const content=document.createElement('div');content.className='panel-content';content.id=key+'-panel-content';while(element.firstChild)content.append(element.firstChild);
 const button=document.createElement('button');button.className='panel-handle';button.type='button';button.setAttribute('aria-controls',content.id);button.innerHTML=`<span class="panel-arrow" aria-hidden="true"></span><span class="panel-name">${title}</span>`;button.onclick=()=>togglePanel(key);element.append(button,content);panelButtons[key]=button;
}
const dock=document.createElement('div');dock.id='bottom-panel-content';dock.className='bottom-panel-content';
const dockBar=document.createElement('div');dockBar.className='dock-toolbar';
const dockButton=document.createElement('button');dockButton.id='toggle-bottom';dockButton.type='button';dockButton.setAttribute('aria-controls',dock.id);dockButton.onclick=()=>togglePanel('bottom');dockBar.append(dockButton);
const compactPlay=document.createElement('button');compactPlay.id='compact-play';compactPlay.textContent='播放／暫停';compactPlay.onclick=()=>$('#play').click();dockBar.append(compactPlay);
panelWorkspace.append(dockBar,dock);for(const selector of ['.transport','#seek','#alignment','#syncrow','#message']){const element=$(selector);if(element)dock.append(element)}
const focusButton=document.createElement('button');focusButton.id='focus-preview';focusButton.type='button';focusButton.onclick=()=>togglePreviewFocus();$('.preview-head').append(focusButton);
function renderPanelState(persist=false){
 for(const key of ['left','right']){const hidden=panelState[key],button=panelButtons[key],element=button.parentElement;panelMain.classList.toggle(key+'-collapsed',hidden);element.classList.toggle('panel-collapsed',hidden);$('#'+key+'-panel-content').hidden=hidden;button.setAttribute('aria-expanded',String(!hidden));button.setAttribute('aria-label',key==='left'?(hidden?'展開素材':'收合素材'):(hidden?'展開儀表與設定':'收合儀表與設定'));button.querySelector('.panel-arrow').textContent=key==='left'?(hidden?'›':'‹'):(hidden?'‹':'›')}
 dock.hidden=panelState.bottom;dockButton.textContent=panelState.bottom?'▴ 顯示時間軸':'▾ 收合時間軸';dockButton.setAttribute('aria-expanded',String(!panelState.bottom));compactPlay.hidden=!panelState.bottom;
 document.body.classList.toggle('preview-focus',!!focusSnapshot);focusButton.textContent=focusSnapshot?'返回編輯':'專注預覽';focusButton.setAttribute('aria-pressed',String(!!focusSnapshot));
 if(persist)localStorage.setItem('apex.panels',JSON.stringify({...panelState,right:inspectorAutoCollapsed?false:panelState.right}));requestAnimationFrame(fitPreviews);
}
function togglePanel(key){if(focusSnapshot)togglePreviewFocus(false);if(key==='right')inspectorAutoCollapsed=false;panelState[key]=!panelState[key];renderPanelState(true)}
// Dual view and lap comparison need the room for the A/B previews and maps: the inspector collapses automatically on
// entering either mode and comes back on returning to single view. The XY data comparison collapses only in dual view;
// lap comparison keeps it open (track-sectors.js opens it and restores its own previous state). An XY panel collapsed by
// dual view stays remembered through a following lap comparison and reopens on returning to single view. A manual
// toggle wins until the mode changes again, and the saved preference (apex.panels) never stores the automatic state.
let inspectorAutoCollapsed=false,xyAutoCollapsed=false,wideViewActive=false,xyCollapseActive=false,xySyncQueued=false;
function wideViewMode(){return (typeof dual!=='undefined'&&!!dual)||document.body.classList.contains('gps-sector-mode')}
function xyCollapseMode(){return typeof dual!=='undefined'&&!!dual&&!document.body.classList.contains('gps-sector-mode')}
function syncWideViewPanels(){
 const wide=wideViewMode();if(wide===wideViewActive)return;wideViewActive=wide;
 // Focus and alignment modes hold their own panel layout and restore a snapshot on exit: change the snapshot instead.
 const target=typeof alignmentModeSnapshot!=='undefined'&&alignmentModeSnapshot?alignmentModeSnapshot.panels:focusSnapshot?focusSnapshot.panels:panelState;
 if(wide){if(!target.right){target.right=true;inspectorAutoCollapsed=true}}
 else if(inspectorAutoCollapsed){target.right=false;inspectorAutoCollapsed=false}
 renderPanelState();queueXYSync();
}
// The XY part runs after the current task's synchronous work: entering lap comparison calls setMode(true) before it
// sets its body class, and that intermediate "plain dual view" state must not collapse XY.
function syncXYPanel(){
 const xy=typeof telemetryPanel!=='undefined'?telemetryPanel:null;if(!xy)return;const collapse=xyCollapseMode();
 if(collapse!==xyCollapseActive){xyCollapseActive=collapse;if(collapse&&xy.open){xy.open=false;xyAutoCollapsed=true}}
 if(!wideViewMode()&&xyAutoCollapsed){xy.open=true;xyAutoCollapsed=false}
}
function queueXYSync(){if(xySyncQueued)return;xySyncQueued=true;queueMicrotask(()=>{xySyncQueued=false;syncXYPanel()})}
function queueWideViewSync(){syncWideViewPanels();queueXYSync()}
// Opening or closing the XY comparison by hand (its summary, mouse or keyboard) takes over from the automatic state.
document.addEventListener('click',event=>{if(event.target?.closest?.('#telemetry-panel > summary'))xyAutoCollapsed=false},true);
function togglePreviewFocus(force){const enter=force===undefined?!focusSnapshot:force;if(enter&&!focusSnapshot){focusSnapshot={panels:{...panelState},clean:$('#clean').checked};panelState={left:true,right:true,bottom:true};$('#clean').checked=true;$('#screens').classList.add('clean')}else if(!enter&&focusSnapshot){panelState=focusSnapshot.panels;$('#clean').checked=focusSnapshot.clean;$('#screens').classList.toggle('clean',focusSnapshot.clean);focusSnapshot=null}renderPanelState()}
function fitPreviews(){const container=$('#screens'),r=container.getBoundingClientRect(),children=[...container.querySelectorAll('.screen')];if(!children.length)return;const count=children.length,gap=count>1?12:0;for(let i=0;i<count;i++){const screen=children[i],size=exportSourceSize(sessions[i]?.videoMetadata),ratio=size?size.width/size.height:16/9,width=Math.max(1,Math.min((r.width-gap*(count-1))/count,r.height*ratio));screen.style.aspectRatio=String(ratio);screen.style.width=width+'px';screen.style.height=(width/ratio)+'px'}}
const panelResize=new ResizeObserver(()=>fitPreviews());panelResize.observe($('#screens'));panelResize.observe(document.querySelector('header'));
const headerResize=new ResizeObserver(entries=>{document.documentElement.style.setProperty('--app-header-height',entries[0].target.getBoundingClientRect().height+'px')});headerResize.observe(document.querySelector('header'));
const previewMutation=new MutationObserver(()=>fitPreviews());previewMutation.observe($('#screens'),{childList:true});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&focusSnapshot){event.preventDefault();togglePreviewFocus(false)}});
const setModeBeforePanels=setMode;setMode=function(...args){const result=setModeBeforePanels(...args);queueWideViewSync();return result};
new MutationObserver(queueWideViewSync).observe(document.body,{attributes:true,attributeFilter:['class']});
renderPanelState();
