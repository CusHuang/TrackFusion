(function(root,factory){const api=factory();if(typeof module!=='undefined'&&module.exports)module.exports=api;else{root.extendedTelemetry=api;for(const[key,spec]of Object.entries(api.metrics))metrics[key]=[spec.zh,spec.unit,spec.max];}})(globalThis,function(){
 const definitions={
  ignitionTiming:{zh:'點火提前角',en:'Ignition timing',unit:'deg',max:60,precision:1,id:10028,min:-180,limit:180},
  tyreTemp:{zh:'胎溫',en:'Tyre temperature',unit:'C',max:120,precision:1,id:1013,min:-100,limit:500},
  tyrePressure:{zh:'胎壓',en:'Tyre pressure',unit:'kPa',max:400,precision:1,id:1014,min:0,limit:5000},
  handbrake:{zh:'手煞車',en:'Handbrake position',unit:'%',max:100,precision:1,id:1019,min:0,limit:100},
  afr:{zh:'空燃比 AFR',en:'Air fuel ratio',unit:':1',max:25,precision:2,id:1023,min:0,limit:1000},
  lambda:{zh:'Lambda',en:'Lambda',unit:'',max:2,precision:3,id:10074,min:0,limit:100},
  maf:{zh:'進氣流量 MAF',en:'Mass airflow rate',unit:'g/s',max:200,precision:2,id:10030,min:0,limit:10000},
  ambientTemp:{zh:'環境溫度',en:'Ambient temperature',unit:'C',max:60,precision:1,id:10031,min:-100,limit:300}
 };
 const wheels={FL:'左前',FR:'右前',RL:'左後',RR:'右後'},positions={1:'Rear',2:'Front',3:'RR',4:'RL',5:'FR',6:'FL'};
 for(const [wheel,label]of Object.entries(wheels))for(const key of ['tyreTemp','tyrePressure'])definitions[key+wheel]={...definitions[key],zh:label+definitions[key].zh,en:definitions[key].en+' '+wheel};
 function channelSpec(id){if(!Number.isInteger(id)||id<0||id>0x03ffffff)return null;
  const base=id&32767,position=(id>>>15)&31,index=(id>>>20)&63,entry=Object.entries(definitions).find(([key,s])=>s.id===base&&!/(FL|FR|RL|RR)$/.test(key));if(!entry)return null;
  let [metric,spec]=entry;let suffix='';if(position){if(!positions[position])return null;suffix=' '+positions[position];if((base===1013||base===1014)&&wheels[positions[position]]){metric+=positions[position];spec=definitions[metric];}}
  return {...spec,metric,header:entry[1].en+suffix+(index?' #'+index:'')};
 }
 function identifyHeader(header){
  const text=String(header).replace(/\s*\*[^*]+$/,'').replaceAll('_',' ');let key=null;
  if(/ignition|timing advance|spark advance|點火/i.test(text))key='ignitionTiming';
  else if(/(?:tyre|tire).*temp|temp.*(?:tyre|tire)|胎溫/i.test(text))key='tyreTemp';
  else if(/(?:tyre|tire).*press|press.*(?:tyre|tire)|胎壓/i.test(text))key='tyrePressure';
  else if(/hand.?brake|parking brake|emergency brake|手煞車/i.test(text))key='handbrake';
  else if(/air.?fuel.*ratio|^AFR\b|空燃比/i.test(text))key='afr';
  else if(/lambda|λ/i.test(text))key='lambda';
  else if(/mass.?air.?flow|maf.?airflow|^Maf\b|進氣流量/i.test(text))key='maf';
  else if(/ambient.*(?:temperature|temp)|^(?:air|outside|external)(?:[ -]air)?[ -](?:temperature|temp)\b|環境溫度|室外溫度/i.test(text))key='ambientTemp';
  if(key==='tyreTemp'||key==='tyrePressure'){
   const wheel=/\b(?:FL|LF|front[ -]?left|left[ -]?front)\b|左前/i.test(text)?'FL':/\b(?:FR|RF|front[ -]?right|right[ -]?front)\b|右前/i.test(text)?'FR':/\b(?:RL|LR|rear[ -]?left|left[ -]?rear)\b|左後/i.test(text)?'RL':/\b(?:RR|rear[ -]?right|right[ -]?rear)\b|右後/i.test(text)?'RR':'';key+=wheel;
  }
  return key;
 }
 return {metrics:definitions,channelSpec,identifyHeader};
});
