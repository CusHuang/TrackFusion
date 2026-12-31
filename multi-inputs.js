'use strict';
const independentInputSchemas={
 pedals:[['throttle','油門','throttle','canbus'],['brake','剎車','brake','canbus'],['clutch','離合器','clutch','canbus']],
 gplot:[['g','G 值','g','calc'],['lateralG','橫向 G','lateralG','calc'],['longitudinalG','縱向 G','longitudinalG','calc'],['brake','剎車狀態','brake','canbus']],
 'race-header':[['gpsRate','更新率 1','raw','gps',true],['canRate','更新率 2','raw','canbus',true]]
};
function widgetInputSchema(w){if(widgetFormat(w)!=='single')return null;return independentInputSchemas[w.design?.startsWith('pedals')?'pedals':w.design]||null;}
function defaultPresetInput(w,s,[key,,metric,group,rate]){if(metric===w.metric&&!rate)return selectedChannel(w,s);const source=rate?group:defaultChannelGroup(metric);return matchingChannel({metric,channelGroup:source,rate:!!rate},s);}
function inputRateLabel(w,key,fallback){const input=w.inputs?.[key];if(!input||input.disabled)return fallback;const group=presetInputChannel(input,sessions[w.source])?.group||input.channelGroup;return sourceRateLabel(group);}
function buildPedalColorEditor(w,panel){
 const section=document.createElement('section');section.className='independent-pedal-colors';section.innerHTML='<b>三踏板顏色</b><p class="hint">各踏板的曲線、直條與圓環使用此顏色。</p>'+[['throttle','油門顏色'],['brake','剎車顏色'],['clutch','離合器顏色']].map(([key,label])=>`<label class="field">${label}<input type="color" data-pedal-color="${key}" value="${pedalColor(w,key)}"></label>`).join('')+'<button type="button" data-reset-pedal-colors>還原預設踏板色</button>';
 panel.prepend(section);section.querySelectorAll('[data-pedal-color]').forEach(input=>{input.oninput=input.onchange=()=>{if(!/^#[0-9a-f]{6}$/i.test(input.value))return;(w.pedalColors??={})[input.dataset.pedalColor]=input.value;renderHUD();};});
 section.querySelector('[data-reset-pedal-colors]').onclick=()=>{delete w.pedalColors;editor();renderHUD();recordPersonalLayoutEdit(w.source);};
}
const formatBeforeIndependentInputs=widgetFormat;
widgetFormat=function(w){return w.containerFormat==='single'&&w.design==='race-dashboard'?'dash':w.containerFormat==='single'&&w.design==='race-telemetry'?'table':formatBeforeIndependentInputs(w);};
function buildIndependentInputs(w,panel,schema){
 const s=sessions[w.source],all=channelRegistry(s),section=document.createElement('section');section.className='independent-inputs';
 section.innerHTML='<b>各欄位獨立來源</b><p class="hint">每一路各自指定來源與欄位；匯入時依數據種類自動配對，沒有對應數據則顯示「—」。</p>';
 for(const descriptor of schema){
  const [key,label,metric,defaultGroup,rate]=descriptor,input=w.inputs?.[key],current=input?presetInputChannel(input,s):defaultPresetInput(w,s,descriptor),group=input?.disabled?'none':input?.channelGroup||'auto';
  const matches=c=>rate?/device update rate/i.test(c.header):c.metric===metric;
  const groups=Object.entries(channelGroups).filter(([name])=>!['reference','circuit','session'].includes(name));
  if(input?.channelGroup&&!groups.some(([name])=>name===input.channelGroup))groups.push([input.channelGroup,channelGroups[input.channelGroup]||input.channelGroup]);
  const row=document.createElement('fieldset');row.dataset.inputKey=key;row.innerHTML=`<legend>${label}</legend><label class="field">數據來源<select data-input-source="${key}">${options([['auto','沿用預設來源'],['none','不顯示數據'],...groups],group)}</select></label>`;
  const channelField=document.createElement('label');channelField.className='field';channelField.append('數據欄位');const picker=document.createElement('select');picker.dataset.inputChannel=key;picker.disabled=group==='none';
  const candidates=all.filter(c=>matches(c)&&(group==='auto'?c.group===(current?.group||defaultGroup):c.group===group));
  picker.innerHTML=options([['',current&&!candidates.includes(current)?'已選欄位不存在':candidates.length?'選擇數據':'此來源無此數據'],...candidates.map(c=>['column:'+c.index,c.header+(c.unit?' ['+c.unit+']':'')+(c.occurrence?' #'+(c.occurrence+1):'')])],current?'column:'+current.index:'');
  if(input?.channel&&!current)picker.options[0].textContent='已選欄位不存在';
  [...picker.options].slice(1).forEach(option=>option.setAttribute('data-literal',''));
  channelField.append(picker);row.append(channelField);section.append(row);
  row.querySelector('[data-input-source]').onchange=event=>{
   const group=event.target.value;
   if(group==='auto'){if(w.inputs){delete w.inputs[key];if(!Object.keys(w.inputs).length)delete w.inputs;}}
   else {const cell={metric,channelGroup:group==='none'?defaultGroup:group};if(rate)cell.rate=true;if(group==='none')cell.disabled=true;else{const first=all.find(c=>matches(c)&&c.group===group);if(first)bindChannel(cell,first);} (w.inputs??={})[key]=cell;}
   updateComposer(w,true);
  };
  picker.onchange=()=>{const c=all.find(c=>'column:'+c.index===picker.value);if(!c)return;const cell={metric,channelGroup:c.group};if(rate)cell.rate=true;bindChannel(cell,c);(w.inputs??={})[key]=cell;updateComposer(w,true);};
 }
 panel.append(section);
 if(w.design==='race-header'){const hint=document.createElement('p');hint.className='hint';hint.textContent='圈數與單圈時間依目前 CSV 計算。';section.append(hint);}
}
const editorBeforeIndependentInputs=editor;
editor=function(){
 editorBeforeIndependentInputs();const w=widgets.find(item=>item.id===selected);if(!w)return;
 const format=$('#widget-format'),oldFormatChange=format.onchange;
 for(const design of ['pedals','pedals-bars','pedals-rings']){const option=document.createElement('option');option.value='model:'+design;option.textContent=presetDesigns[design].label;format.append(option);}
 if(widgetFormat(w)==='single'&&w.design?.startsWith('pedals'))format.value='model:'+w.design;
 format.onchange=()=>{if(!format.value.startsWith('model:')){if(format.value==='single'&&w.design?.startsWith('pedals'))delete w.design;oldFormatChange();return;}if(w.metric!=='throttle'){delete w.channel;delete w.channelGroup;}w.metric='throttle';w.design=format.value.slice(6);w.style=w.design==='pedals-rings'?'circle':'number';w.theme='mountain';w.containerFormat='single';updateComposer(w,true);};
 const schema=widgetInputSchema(w);if(!schema)return;
 if(w.design?.startsWith('pedals'))buildPedalColorEditor(w,$('[data-composer-page="appearance"]'));
 for(const id of ['channel-source','metric','maxval'])$('#'+id)?.closest('.field')?.remove();
 $$('#editor .channel-note').forEach(note=>note.remove());
 const panel=$('[data-composer-page="data"]');buildIndependentInputs(w,panel,schema);
};
const listBeforeIndependentInputs=widgetList;
function reconcileWidgetChannels(){for(const w of widgets){const s=sessions[w.source];for(const binding of [w,...(w.cells||[]),...Object.values(w.inputs||{})]){const c=matchingChannel(binding,s);if(c){if(binding.metric==='raw'&&/^RCZ channel \d+/.test(binding.channel?.header||'')&&extendedTelemetry.metrics[c.metric])binding.metric=c.metric;binding.channel={header:c.header,occurrence:c.occurrence};binding.channelGroup=c.group;}}}}
widgetList=function(){reconcileWidgetChannels();listBeforeIndependentInputs();for(const w of widgets){if(!widgetInputSchema(w)||!Object.keys(w.inputs||{}).length)continue;const button=$(`[data-select="${w.id}"]`);if(!button)continue;let badge=button.querySelector('.sensor-list-label');if(!badge){badge=document.createElement('small');badge.className='sensor-list-label';button.append(badge);}badge.textContent='獨立來源';}};
const validateBeforeIndependentInputs=validatePersonalLayout;
validatePersonalLayout=function(data){const clean=validateBeforeIndependentInputs(data);const keys=new Set(Object.values(independentInputSchemas).flat().map(d=>d[0]));for(const w of clean.widgets){if(w.inputs===undefined)continue;if(!w.inputs||typeof w.inputs!=='object'||Array.isArray(w.inputs)||Object.keys(w.inputs).length>16)throw Error('獨立來源設定無效');for(const[key,input]of Object.entries(w.inputs)){if(!keys.has(key)||!input||typeof input!=='object'||!metrics[input.metric]||!Object.hasOwn(channelGroups,input.channelGroup))throw Error('獨立來源設定無效');if(input.disabled!==undefined&&typeof input.disabled!=='boolean'||input.rate!==undefined&&typeof input.rate!=='boolean')throw Error('獨立來源設定無效');if(input.channel&&(typeof input.channel.header!=='string'||input.channel.header.length>512||!Number.isInteger(input.channel.occurrence)||input.channel.occurrence<0))throw Error('欄位來源無效');}}return clean;};
const validateBeforePedalColors=validatePersonalLayout;
validatePersonalLayout=function(data){const clean=validateBeforePedalColors(data);for(const w of clean.widgets){if(w.pedalColors===undefined)continue;if(!w.pedalColors||typeof w.pedalColors!=='object'||Array.isArray(w.pedalColors))throw Error('踏板顏色設定無效');for(const[key,value]of Object.entries(w.pedalColors))if(!['throttle','brake','clutch'].includes(key)||typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))throw Error('踏板顏色設定無效');}return clean;};
editor();widgetList();
