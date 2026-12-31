'use strict';
// Keep saved bindings intact; the editor presents metric -> source -> column.
function dataKind(binding){return binding.rate?'device-rate':binding.metric;}
function defaultDataSource(metric){return metric==='raw'?'other':defaultChannelGroup(metric);}
function dataKindChoices(utilities=true){return Object.entries(metrics).filter(([key])=>utilities||!['gps','lap'].includes(key)).map(([key,info])=>[key,info[0]]).concat([['device-rate','裝置更新率']]);}
function dataKindMatches(binding,c){return binding.rate?/device update rate/i.test(c.header):c.metric===binding.metric;}
function dataCandidates(binding,s){return channelRegistry(s).filter(c=>dataKindMatches(binding,c)&&(c.count>0||c.virtual));}
function assignDataChannel(binding,c){const max=binding.max,rate=binding.rate;bindChannel(binding,c);if(max!==undefined)binding.max=max;if(rate)binding.rate=true;}
function chooseDataKind(binding,key,s){
 const previous=dataKind(binding);binding.metric=key==='device-rate'?'raw':key;if(key==='device-rate')binding.rate=true;else delete binding.rate;
 delete binding.channel;delete binding.channelGroup;if(previous!==key)delete binding.max;
 if(binding.metric==='gps'||binding.metric==='lap'){binding.channelGroup=binding.metric==='gps'?'gps':'session';return;}
 const c=binding.rate?dataCandidates(binding,s)[0]:binding.metric==='raw'?null:preferredChannel(binding,s)||matchingChannel(binding,s);if(c)assignDataChannel(binding,c);
}
function buildDataFirstFields(binding,s,ids,refresh,{utilities=true,metricOptions=null}={}){
 const section=document.createElement('section');section.className='data-first-fields';
 const current=selectedChannel(binding,s),all=dataCandidates(binding,s),utility=['gps','lap'].includes(binding.metric),defaultGroup=binding.metric==='gps'?'gps':binding.metric==='lap'?'session':binding.channelGroup||current?.group||defaultDataSource(binding.metric);
 const source=current?.group||defaultGroup,groups=Object.keys(channelGroups).filter(key=>all.some(c=>c.group===key));if(!groups.includes(source))groups.push(source);
 section.innerHTML=composerField('數據種類',`<select id="${ids.metric}">${options(metricOptions||dataKindChoices(utilities),dataKind(binding))}</select>`)+composerField('數據來源',`<select id="${ids.source}">${options(groups.map(key=>[key,channelGroups[key]||key]),source)}</select>`);
 const metric=section.querySelector('#'+ids.metric),sourceInput=section.querySelector('#'+ids.source);sourceInput.disabled=utility||!all.length;
 const channelField=document.createElement('label');channelField.className='field';channelField.append('數據欄位');const column=document.createElement('select');column.id=ids.column;
 const candidates=all.filter(c=>c.group===source);column.innerHTML=options([['',candidates.length?'選擇數據':'此來源無此數據'],...candidates.map(c=>['column:'+c.index,c.header+(c.unit?' ['+c.unit+']':'')+(c.occurrence?' #'+(c.occurrence+1):'')])],current?'column:'+current.index:'');
 [...column.options].slice(1).forEach(option=>option.setAttribute('data-literal',''));column.disabled=!candidates.length;channelField.hidden=candidates.length===1&&!!current;channelField.append(column);if(!utility)section.append(channelField);
 const onMetric=()=>{if(metric.value===dataKind(binding)||!metric.value)return;chooseDataKind(binding,metric.value,s);refresh();};metric.onchange=metric.oninput=onMetric;
 sourceInput.onchange=()=>{const c=all.find(c=>c.group===sourceInput.value);if(!c)return;assignDataChannel(binding,c);refresh();};
 column.onchange=column.oninput=()=>{const c=all.find(c=>'column:'+c.index===column.value);if(!c)return;if(binding.channel?.header===c.header&&binding.channel?.occurrence===c.occurrence&&binding.channelGroup===c.group)return;assignDataChannel(binding,c);refresh();};
 return section;
}
function widgetDataCategory(w){return w.design?.startsWith('pedals')?'bundle:pedals':w.design==='gplot'?'bundle:gplot':w.design==='race-header'?'bundle:race-header':dataKind(w);}
function changeWidgetDataCategory(w,key){
 if(!key.startsWith('bundle:')){delete w.design;chooseDataKind(w,key,sessions[w.source]);return;}
 const family=key.slice(7),metric=family==='pedals'?'throttle':family==='gplot'?'g':'lap';if(w.metric!==metric)chooseDataKind(w,metric,sessions[w.source]);
 w.containerFormat='single';w.design=family==='pedals'?(w.design?.startsWith('pedals')?w.design:'pedals-bars'):family;w.style=family==='gplot'?'circle':'number';w.theme=family==='race-header'?'race':'mountain';
}
function copyDataBinding(from,to){for(const key of ['metric','channelGroup','channel','rate','max']){if(from[key]===undefined)delete to[key];else to[key]=typeof from[key]==='object'?structuredClone(from[key]):from[key];}if(!to.channelGroup)to.channelGroup=defaultDataSource(to.metric);}
const editorBeforeDataFirst=editor;
editor=function(){
 editorBeforeDataFirst();const w=widgets.find(item=>item.id===selected);if(!w)return;
 const s=sessions[w.source],data=$('[data-composer-page="data"]'),appearance=$('[data-composer-page="appearance"]'),formatField=$('#editor .composer-format'),format=$('#widget-format');if(!data||!format)return;
 if(w.metric!=='throttle'&&!w.design?.startsWith('pedals'))for(const option of [...format.options])if(option.value.startsWith('model:pedals'))option.remove();
 const quickOpacity=$('#editor .quick-opacity');if(quickOpacity)appearance.prepend(quickOpacity);
 const rebuild=()=>{editor();widgetList();renderHUD();};
 const kindOptions=dataKindChoices().concat([['bundle:pedals','三踏板'],['bundle:gplot','G 值圓盤（多路數據）'],['bundle:race-header','單圈與來源更新率']]);
 if(widgetFormat(w)==='single'){
  const schema=widgetInputSchema(w);
  if(!schema){for(const id of ['metric','channel-source','channel-column'])$('#'+id)?.closest('.field')?.remove();const fields=buildDataFirstFields(w,s,{metric:'metric',source:'channel-source',column:'channel-column'},rebuild,{metricOptions:kindOptions});data.prepend(fields);
   const picker=fields.querySelector('#metric');picker.value=widgetDataCategory(w);const change=()=>{if(!picker.value||picker.value===widgetDataCategory(w))return;changeWidgetDataCategory(w,picker.value);rebuild();};picker.oninput=picker.onchange=change;
   $('#g-input-source')?.closest('.field')?.remove();
  }else{
   $('#metric')?.closest('.field')?.remove();const field=document.createElement('label');field.className='field data-category-field';field.innerHTML='數據種類<select id="metric">'+options(kindOptions,widgetDataCategory(w))+'</select>';data.prepend(field);const picker=field.querySelector('select');picker.oninput=picker.onchange=()=>{if(picker.value===widgetDataCategory(w))return;changeWidgetDataCategory(w,picker.value);rebuild();};
   for(const [key,,metric,defaultGroup,rate]of schema){const input=w.inputs?.[key],current=input?presetInputChannel(input,s):defaultPresetInput(w,s,schema.find(d=>d[0]===key)),select=$(`[data-input-source="${key}"]`);if(!select)continue;const value=select.value,groups=Object.keys(channelGroups).filter(group=>channelRegistry(s).some(c=>c.group===group&&(rate?/device update rate/i.test(c.header):c.metric===metric)&&(c.count>0||c.virtual)));if(input?.channelGroup&&!groups.includes(input.channelGroup))groups.push(input.channelGroup);select.innerHTML=options([['auto','沿用預設來源'],['none','不顯示數據'],...groups.map(group=>[group,channelGroups[group]])],value);const column=$('[data-input-channel="'+key+'"]');if(column)column.closest('.field').hidden=value==='none'||column.options.length===2&&column.value!=='';}
  }
 }else{
  const active=composerSlots.get(w.id)||0,cell=w.cells[active],fields=$('#composer-slot-fields');
  for(const id of ['slot-metric','slot-source','slot-channel'])$('#'+id)?.closest('.field')?.remove();
  const choices=buildDataFirstFields(cell,s,{metric:'slot-metric',source:'slot-source',column:'slot-channel'},rebuild,{utilities:false});fields.insertBefore(choices,fields.children[1]||null);
 }
 // A format is the final data step, after metric and source decisions.
 const stage=document.createElement('section');stage.className='data-first-format';formatField.firstChild.textContent='顯示格式';stage.append(formatField);const style=$('#style')?.closest('.field');if(style)stage.append(style);const maximum=$('#maxval')?.closest('.field');if(maximum)stage.append(maximum);data.append(stage);
 for(const note of [...data.querySelectorAll(':scope>p.hint')])if(note.textContent.startsWith('尚未對應或超出時間範圍'))stage.append(note);
 const originalFormatChange=format.onchange;format.onchange=()=>{
  const target=format.value,previous=widgetFormat(w);
  if(Object.hasOwn(containerFormats,target)&&target!=='single'&&!Array.isArray(w.cells)){
   const draft={...w,containerFormat:target};prepareContainer(draft);w.cells=draft.cells;w.cellCount=draft.cellCount;w.columns=draft.columns;
   if(!['gps','lap'].includes(w.metric))copyDataBinding(w,w.cells[0]);
  }else if(target==='single'&&previous!=='single'){const cell=w.cells?.[composerSlots.get(w.id)||0];if(cell)copyDataBinding(cell,w);}
  originalFormatChange();
 };
};
editor();
