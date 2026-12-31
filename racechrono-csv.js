'use strict';
// RaceChrono v3 stores device origins in a separate row. Keep duplicate channels
// distinct by attaching the same source suffix used by the legacy CSV reader.
function normalizeRaceChronoRows(rows){
 // Legacy RaceChrono exports encode units in headers instead of a unit row.
 // Preserve those original headers (including duplicates) for channel bindings.
 if(rows.some(row=>/^This file is created using RaceChrono/i.test(row[0]||''))){
  const index=rows.findIndex(row=>row.some(cell=>/^Timestamp \((?:s|ms)\)$/i.test(cell))&&row.some(cell=>/^Lap #$/i.test(cell)));
  if(index>=0){const out=rows.slice(),units=rows[index].map(cell=>cell.match(/\(([^()]+)\)\s*$/)?.[1]||'');out.splice(index+1,0,units);return out;}
 }
 if(!rows.some(row=>row[0]==='Format'&&row[1]==='3'))return rows;
 const index=rows.findIndex(row=>row.includes('timestamp')&&row.includes('elapsed_time'));
 if(index<0)return rows;
 const devices=rows[index+2];
 if(!devices||!devices.some(value=>/^\d+:\s*(gps|obd|canbus|calc|acc|gyro)$/i.test(value)))return rows;
 const names={timestamp:'Timestamp',fragment_id:'Fragment ID',lap_number:'Lap #',elapsed_time:'Elapsed time',distance_traveled:'Distance',device_update_rate:'Device update rate',device_battery_level:'Device battery level',fix_type:'Fix type',accelerator_pos:'Accelerator position',brake_pos:'Brake position',clutch_pos:'Clutch position',coolant_temp:'Coolant temperature',engine_oil_temp:'Oil temperature',intake_temp:'Intake temperature',combined_acc:'Combined acceleration',lateral_acc:'Lateral acceleration',longitudinal_acc:'Longitudinal acceleration',lean_angle:'Lean angle',steering_angle:'Steering angle'};
 const out=rows.slice();
 out[index]=rows[index].map((header,i)=>{const name=names[header]||header.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()),source=devices[i]?.match(/^(?:\d+:\s*)?(gps|obd|canbus|calc|acc|gyro)$/i)?.[1];return source?name+' *'+source.toUpperCase():name;});
 out.splice(index+2,1);
 return out;
}
if(typeof module!=='undefined')module.exports={normalizeRaceChronoRows};
