'use strict';
// Export renderers must use their supplied snapshot, never the editor's last layout.
if(new URLSearchParams(location.search).get('render')!=='export'){
 const key='trackfusion.last-layout.v1',revisions=[0,0];let targetRevision=0,modeRevision=0,memoryError=false;
 const originalReference=applyReferenceLayout,originalPersonal=applyPersonalLayout;
 function validChoice(value){return typeof value==='string'&&(value===''||[...referenceGroup.querySelectorAll('option')].some(o=>o.value===value)||/^personal:[^/\\]{1,240}$/.test(value));}
 // Desktop builds also keep the choice in the main-process preferences file (survives a lost Chromium storage folder).
 let restored=false;
 function remember(){
  const data={version:1,choices:presetChoiceBySource.map(c=>validChoice(c)?c:''),target:Number($('#preset-target').value)||0,dual};
  try{localStorage.setItem(key,JSON.stringify(data));}
  catch{if(!memoryError){memoryError=true;msg('無法記住上次版面，請確認內部資料夾可寫入。');}}
  if(restored)window.apexDesktop?.rememberLayout?.(data).catch(()=>{});
 }
 function cleanMemory(data){return data?.version===1&&Array.isArray(data.choices)?{choices:[0,1].map(i=>validChoice(data.choices[i])?data.choices[i]:''),target:data.target===1?1:0,dual:data.dual===true}:null;}
 async function readMemory(){let saved=null;try{saved=(await window.apexDesktop?.lastSession?.())?.layout;}catch{}if(cleanMemory(saved))return cleanMemory(saved);try{return cleanMemory(JSON.parse(localStorage.getItem(key)||'null'));}catch{return null;}}
 applyReferenceLayout=function(name,source=0){revisions[source]++;if(source===1)modeRevision++;const result=originalReference(name,source);remember();return result;};
 applyPersonalLayout=async function(id,source=0,isCurrent=()=>true){const revision=++revisions[source];if(source===1)modeRevision++;const result=await originalPersonal(id,source,()=>revisions[source]===revision&&isCurrent());if(revisions[source]===revision&&isCurrent()&&presetChoiceBySource[source]==='personal:'+id)remember();return result;};
 const originalEdit=recordPersonalLayoutEdit;
 recordPersonalLayoutEdit=function(source){revisions[source]++;const result=originalEdit(source),draft=layoutDrafts.get(activeLayoutDrafts[source]);remember();draft?.saving?.then(remember,()=>{});return result;};
 const originalSave=savePersonalLayout;
 savePersonalLayout=async function(...args){const id=await originalSave(...args);remember();return id;};
 const originalDelete=deletePersonalLayout;
 deletePersonalLayout=async function(...args){const result=await originalDelete(...args);remember();return result;};
 $('#preset-target').addEventListener('change',()=>{targetRevision++;modeRevision++;remember();});
 for(const button of [$('#single'),$('#dual'),$('#gps-sectors-mode')].filter(Boolean))button.addEventListener('click',()=>{modeRevision++;remember();});
 async function restore(){try{await restoreChoices();}finally{restored=true;}}
 // Default layout (user, v0.1.148): the personal layout named 自訂1 / Custom1 when A has no remembered choice
 // or only the built-in default; a reference preset or another personal layout chosen by the user still wins.
 function defaultChoice(){const layout=allPersonalLayouts().find(item=>/^(自訂\s*1|Custom\s*1)$/i.test(String(item.name||'').trim()));return layout?'personal:'+layout.id:'';}
 async function restoreChoices(){
  const versions=[...revisions],targetVersion=targetRevision,modeVersion=modeRevision;
  const data=await readMemory()||{choices:['',''],target:0,dual:false};
  await refreshPersonalLayouts();
  if(!data.choices[0])data.choices[0]=defaultChoice();
  for(let source=0;source<2;source++){
   const choice=data.choices[source],current=()=>revisions[source]===versions[source]&&(source===0||modeRevision===modeVersion);
   if(!choice||!current())continue;
   try{
    if(choice.startsWith('personal:'))await originalPersonal(choice.slice(9),source,current);
    else if(current())originalReference(choice,source);
   }catch(error){if(current()){presetChoiceBySource[source]='';msg('上次使用的版面無法載入，保留目前版面：'+error.message);}}
  }
  if(modeRevision===modeVersion)setMode(false);
  if(targetRevision===targetVersion)$('#preset-target').value='0';
  const target=Number($('#preset-target').value)||0;renderPersonalOptions(presetChoiceBySource[target]);
  selected=widgets.find(w=>w.source===target)?.id||widgets[0]?.id;widgetList();editor();renderHUD();remember();
 }
 window.addEventListener('pagehide',remember);
 window.trackFusionLayoutMemory={restore,remember,ready:restore().catch(error=>msg('載入上次版面失敗：'+error.message))};
}
