'use strict';
// TrackFusion web app: copies a picked File into the Origin Private File System (Media/<dir>/<name>) with a
// synchronous access handle, reporting progress. Replies {job,ok} / {job,ok:false,error,name,unsupported}; the page
// falls back to createWritable on the main thread when this API is missing.
const cancelled=new Set();
const settle=value=>value&&typeof value.then==='function'?value:Promise.resolve(value);
onmessage=async event=>{
 const {job,op,file,dir,name}=event.data||{};
 if(op==='cancel'){cancelled.add(job);return;}
 if(op!=='copy')return;
 let access=null;
 try{
  const root=await navigator.storage.getDirectory(),media=await root.getDirectoryHandle('Media',{create:true}),folder=await media.getDirectoryHandle(dir,{create:true}),handle=await folder.getFileHandle(name,{create:true});
  if(typeof handle.createSyncAccessHandle!=='function')throw Object.assign(Error('createSyncAccessHandle unavailable'),{unsupported:true});
  access=await handle.createSyncAccessHandle();
  await settle(access.truncate(0));
  const CHUNK=8*1024*1024,size=file.size;let position=0,last=0;
  while(position<size){
   if(cancelled.has(job))throw Error('cancelled');
   const bytes=new Uint8Array(await file.slice(position,Math.min(size,position+CHUNK)).arrayBuffer());
   if(!bytes.length)throw Error('Could not read the picked file');
   let written=0;
   while(written<bytes.length){const count=await settle(access.write(bytes.subarray(written),{at:position+written}));if(!(count>0))throw Error('OPFS write failed');written+=count;}
   position+=bytes.length;
   const now=Date.now();if(now-last>150){last=now;postMessage({job,progress:position/size*100});}
  }
  await settle(access.flush());await settle(access.close());access=null;
  postMessage({job,ok:true});
 }catch(error){
  try{if(access)await settle(access.close());}catch{}
  postMessage({job,ok:false,error:String(error?.message||error),name:error?.name||'Error',unsupported:!!error?.unsupported});
 }finally{cancelled.delete(job);}
};
