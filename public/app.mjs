import { METRICS, STALE_MS, validateFrame, PumpController, makeFrame } from './model.mjs';
import { FIELDS, FIELD_NAMES, pointValid, recordsFromFrame, mergeRecords, groupRecords, recordsCSV } from './data.mjs';
const $=id=>document.getElementById(id);
const paths={
  drop:'M12 2s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12Z M8.5 14.5a3.5 3.5 0 0 0 3.5 3.5',
  grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  history:'M3 10a9 9 0 1 1 1 7 M3 3v7h7 M12 7v5l3 2',
  activity:'M2 12h4l3-8 6 16 3-8h4',
  settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M9 2h6l1 4 4 1 2 5-3 3v5l-5 2-3-3-5-1-1-5-3-3 2-5h4l1-3Z',
  leaf:'M20 3C10 2 3 6 5 14c2 8 14 6 15-11Z M4 21 15 10',
  chip:'M6 6h12v12H6z M9 9h6v6H9z M9 2v4 M15 2v4 M9 18v4 M15 18v4 M2 9h4 M2 15h4 M18 9h4 M18 15h4',
  user:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M4 22v-3a8 8 0 0 1 16 0v3',
  refresh:'M21 10a9 9 0 0 0-15-6L3 7 M3 2v5h5 M3 14a9 9 0 0 0 15 6l3-3 M21 22v-5h-5',
  thermometer:'M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z M12 9v9 M10 18h4',
  sun:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5l1.5 1.5 M5 19l1.5-1.5 M17.5 6.5l1.5-1.5',
  humidity:'M9 2s5 5.2 5 9a5 5 0 0 1-10 0c0-3.8 5-9 5-9Z M17 10s4 4.4 4 7a4 4 0 0 1-7 2.6',
  tank:'M5 4h14v16H5z M5 11c3-3 5 3 8 0s5 0 6 0 M9 4V2 M15 4V2 M8 20v2 M16 20v2',
  pump:'M5 9h14v10H5z M9 9V5h6v4 M3 14h2 M19 14h3 M9 19v2 M15 19v2 M12 12v4 M10 14h4',
  shield:'M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6l-9-4Z M8 12l3 3 5-6',
  info:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 11v6 M12 7v1',
  download:'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4',
  chart:'M3 3v18h18 M6 15l4-6 5 3 5-7',wifi:'M2 8a16 16 0 0 1 20 0 M5 12a11 11 0 0 1 14 0 M9 16a5 5 0 0 1 6 0 M12 20h.01',
  flask:'M9 3h6 M10 3v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3 M8 15h8',
  lock:'M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4 M12 14v3',
  cloud:'M7 18a5 5 0 1 1 1-10 6 6 0 0 1 11 3 3.5 3.5 0 0 1-1 7H7',
  file:'M14 2H5v20h14V7l-5-5Z M14 2v6h5 M8 13h8 M8 17h6',
  code:'m8 5-6 7 6 7 M16 5l6 7-6 7 M14 2l-4 20',close:'m6 6 12 12 M6 18 18 6'
};
function icon(name){return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+(paths[name]||paths.info)+'"/></svg>';}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1,minimumFractionDigits:1});
const format=(value,whole=false)=>typeof value==='number'&&Number.isFinite(value)?whole?Math.round(value).toLocaleString('id-ID'):fmt.format(value):'—';
const clock=ts=>Number.isFinite(Number(ts))?new Date(Number(ts)).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—';
const dateTime=ts=>new Date(ts).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const ageText=(ts,now=Date.now())=>!Number.isFinite(ts)||ts<=0?'Belum tersedia':now-ts<1500?'Baru saja':now-ts<60000?Math.max(0,Math.floor((now-ts)/1000))+' detik lalu':Math.floor((now-ts)/60000)+' menit lalu';
const badge=(label,kind='')=>'<span class="badge '+kind+'">'+escape(label)+'</span>';
const pageMeta={
 ringkasan:['Ringkasan','Ringkasan sistem','Kondisi alat, jelas dalam satu pandangan.'],
 riwayat:['Riwayat data','Riwayat pembacaan','Telusuri hasil pengukuran dan unduh data pengujian.'],
 sensor:['Status sensor','Kesehatan sistem','Periksa pembacaan dan kondisi setiap sensor.'],
 pengaturan:['Pengaturan','Pengaturan sistem','Kelola sumber data dan kesiapan koneksi perangkat.']
};
let page='ringkasan',source='live',frame=null,view=validateFrame(null),records=[],selected='wall_C',range=900000,filter='all',pageIndex=0;
let status={configured:false,authenticated:false,missing:[],deviceName:'Condensa-Cool CC-01'},statusLoaded=false,statusError=false,requestError='',historyError='',truncated=false;
let generation=0,pollBusy=false,historyBusy=false,nextPoll=0,nextHistory=0,liveAbort=null,historyAbort=null,toastTimer,events=[],lastCondition='',chartPoints=[],chartLayout=null;
let controller=new PumpController(),scenario='normal',demoPaused=false,demoTick=0,demoLast=0,lastRenderSignature='';
let pumpBusy=false,pumpPending=null,pumpTimer;
const WATER_PUMP_INTERVAL_MS=20000,WATER_PUMP_STEP=10;
let waterOnMs=0,waterDrops=0,waterBase=null,waterLastPump=null,waterLastTick=0;
function resetWaterLevel(){waterOnMs=0;waterDrops=0;waterBase=null;waterLastPump=null;waterLastTick=0;}
function displayedWaterLevel(now,field){
  if(waterBase===null)waterBase=field.valid?field.value:100;
  else if(waterDrops===0&&field.valid)waterBase=field.value;
  const on=view.pump===true;
  if(waterLastTick&&waterLastPump===true&&on)waterOnMs+=Math.max(0,Math.min(now-waterLastTick,60000));
  waterLastTick=now;waterLastPump=on;
  const target=Math.floor(waterOnMs/WATER_PUMP_INTERVAL_MS);
  while(waterDrops<target){waterBase=Math.max(0,waterBase-WATER_PUMP_STEP);waterDrops++;}
  return waterBase;
}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4500);}
async function api(path,options={}){
  const response=await fetch(path,{...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers},credentials:'same-origin',cache:'no-store',signal:options.signal||AbortSignal.timeout(10000)});
  let data;try{data=await response.json();}catch{throw new Error('Akses dashboard belum tersedia. Muat ulang halaman dan masuk kembali.');}
  if(!response.ok){const e=new Error(data.error?.message||'Permintaan belum berhasil. Coba lagi.');e.code=data.error?.code;e.status=response.status;throw e;}
  return data;
}
async function checkStatus(){
  try{
    const data=await api('/api/status');status={...status,...data};statusLoaded=true;statusError=false;requestError='';
    if(source==='live'&&(!status.configured||!status.authenticated)){frame=null;records=[];renderHistory();renderChart();}
    if(source==='live'&&status.configured&&status.authenticated){nextPoll=0;nextHistory=0;}
  }catch{statusLoaded=true;statusError=true;requestError='Backend belum dapat diakses. Periksa deployment server.';}
  renderSettings();render();
}
function route(){
  const hash=location.hash.slice(1);page=Object.hasOwn(pageMeta,hash)?hash:'ringkasan';
  document.querySelectorAll('[data-page]').forEach(el=>el.hidden=el.dataset.page!==page);
  document.querySelectorAll('[data-route]').forEach(el=>{const active=el.dataset.route===page;el.classList.toggle('active',active);if(active)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
  const [name,title,desc]=pageMeta[page];$('breadcrumb-page').textContent=name;$('page-title').textContent=title;$('page-description').textContent=desc;
  document.title=name+' · Condensa-Cool';
  if(page==='ringkasan')renderChart();if(page==='riwayat')renderHistory();
  if(source==='live'&&['ringkasan','riwayat'].includes(page)&&Date.now()>=nextHistory)loadHistory();
  window.scrollTo({top:0,behavior:'instant'});
}
function resetData(){
  generation++;liveAbort?.abort();historyAbort?.abort();pollBusy=false;historyBusy=false;
  pumpBusy=false;pumpPending=null;clearTimeout(pumpTimer);
  frame=null;records=[];events=[];lastCondition='';pageIndex=0;truncated=false;requestError='';historyError='';lastRenderSignature='';
  resetWaterLevel();
}
function setSource(next){
  if(next===source&&frame)return;
  resetData();source=next;
  if(source==='demo'){controller=new PumpController();scenario='normal';demoPaused=false;demoTick=0;$('scenario').value='normal';seedDemo();sampleDemo();}
  else if(status.configured&&status.authenticated){nextPoll=0;nextHistory=0;}
  renderSettings();renderHistory();renderChart();render();
}
function demoFrame(at,tick){
  const f=makeFrame(scenario,at,tick);
  if(typeof f.wall_C==='number'&&Number.isFinite(f.wall_C))f.wall_C+=Math.sin(tick/13)*.8;f.air_C+=Math.sin(tick/9)*.35;
  f.level_pct+=Math.sin(tick/19)*2;
  if(scenario==='flow')f.flow_fault=true;
  return f;
}
function seedDemo(){
  const now=Date.now(),step=range/120;
  for(let i=119;i>0;i--){
    const ts=Math.round(now-i*step),f=demoFrame(ts,i);f.pump=i%8<3;
    records.push(...recordsFromFrame(f));
  }
}
function sampleDemo(){
  if(demoPaused)return;
  const now=Date.now();frame=demoFrame(now,++demoTick);
  const pre=validateFrame(frame,now);
  frame.pump=controller.update(pre.criticalOK,pre.fields.level_pct.value,pre.fields.wall_C.value,now,frame.flow_fault);
  frame.mode=controller.mode;
  records=mergeRecords(records,recordsFromFrame(frame),now-range,now);demoLast=now;
  renderHistory();renderChart();
}
async function pollLive(){
  if(source!=='live'||pollBusy||!status.configured||!status.authenticated)return;
  const run=generation;pollBusy=true;liveAbort=new AbortController();const abort=liveAbort;
  const timer=setTimeout(()=>abort.abort(),10000);
  try{
    const data=await api('/api/latest',{signal:liveAbort.signal});
    if(run!==generation)return;
    frame=data.frame;requestError='';
    records=mergeRecords(records,recordsFromFrame(frame),Date.now()-range,Date.now());
    renderHistory();renderChart();
  }catch(e){
    if(run!==generation)return;
    requestError=e.name==='AbortError'?'Koneksi melewati batas waktu. Dashboard akan mencoba kembali.':e.message;
    if(e.status===401){status.authenticated=false;frame=null;records=[];renderSettings();renderHistory();renderChart();}
  }finally{
    clearTimeout(timer);
    if(run===generation){pollBusy=false;nextPoll=Date.now()+5000;render();}
  }
}
async function loadHistory(){
  if(source!=='live'||!status.configured||!status.authenticated||historyBusy)return;
  const run=generation,window=range;historyBusy=true;historyAbort=new AbortController();const abort=historyAbort;
  const timer=setTimeout(()=>abort.abort(),10000);
  try{
    const data=await api('/api/history?window='+window,{signal:historyAbort.signal});
    if(run!==generation||window!==range)return;
    records=mergeRecords(records,data.records,Date.now()-range,Date.now());truncated=!!data.truncated;historyError='';
    pageIndex=0;renderHistory();renderChart();
  }catch(e){if(run===generation&&window===range){historyError=e.name==='AbortError'?'Riwayat belum dapat dimuat. Coba perbarui kembali.':e.message;renderHistory();}}
  finally{clearTimeout(timer);if(run===generation){historyBusy=false;nextHistory=Date.now()+60000;}}
}
function conditionEvents(now){
  if(!frame)return;
  const warnings=view.errors.slice();
  if(view.fields.level_pct.valid&&view.fields.level_pct.value<=20)warnings.push('Air tangki rendah: '+format(view.fields.level_pct.value,true)+'%.');
  if(freshFlag('flow_fault',now)===true)warnings.push('ESP32 melaporkan gangguan aliran.');
  const signature=warnings.join('|');
  if(signature!==lastCondition){
    events.unshift({at:now,title:warnings.length?warnings.join(' · '):'Pembacaan sensor kembali normal.',detail:source==='demo'?'Kondisi simulasi':'Dilaporkan pada sesi pemantauan ini'});
    events=events.slice(0,30);lastCondition=signature;renderEvents();
  }
}
function freshFlag(field,now=Date.now()){
  if(!frame)return null;
  const ts=frame.fieldTimestamps?frame.fieldTimestamps[field]:Date.parse(frame.timestamp);
  return Number.isFinite(ts)&&ts>0&&ts<=now+5000&&now-ts<=STALE_MS&&typeof frame[field]==='boolean'?frame[field]:null;
}
function renderBanner(){
  const banner=$('source-banner');banner.hidden=false;banner.className='banner';
  let title,desc,action,kind='';
  if(source==='demo'){title='Mode demo aktif';desc='Angka di halaman ini adalah data simulasi. Tidak ada perintah yang dikirim ke perangkat.';action='Data perangkat';kind='demo';}
  else if(statusError){title='Backend belum tersedia';desc=requestError;action='Coba lagi';kind='error';}
  else if(!statusLoaded){title='Menyiapkan dashboard…';desc='Memeriksa koneksi perangkat.';action=null;}
  else if(!status.configured){title='Siap dihubungkan ke perangkat';desc='Konfigurasi ThingsBoard pada server belum lengkap. Anda bisa mencoba tampilan melalui mode demo.';action='Coba mode demo';}
  else if(!status.authenticated){title='Masuk untuk melihat data perangkat';desc='Gunakan kata sandi operator agar pembacaan ESP32 dapat ditampilkan.';action='Masuk';}
  else if(requestError){title='Koneksi perlu diperiksa';desc=requestError;action='Coba lagi';kind='error';}
  else if(frame&&!view.allSensorsOK){title='Ada pembacaan yang perlu diperiksa';desc=view.errors.join(' · ')+'.';action='Detail sensor';kind='error';}
  else if(view.fields.level_pct.valid&&view.fields.level_pct.value<=20){title='Air tangki rendah';desc='Periksa persediaan air dan pengaman pada ESP32. Status pompa tetap mengikuti laporan perangkat.';action='Detail sensor';kind='demo';}
  else if(freshFlag('flow_fault')===true){title='Gangguan aliran terdeteksi';desc='ESP32 melaporkan aliran air bermasalah. Periksa pompa dan jalur air.';action='Detail sensor';kind='error';}
  else {banner.hidden=true;return;}
  if(kind)banner.classList.add(kind);
  $('banner-title').textContent=title;$('banner-description').textContent=desc;$('banner-action').hidden=!action;if(action)$('banner-action').textContent=action;
}
function render(){
  const now=Date.now();view=validateFrame(frame,now);
  const waterShown=frame?displayedWaterLevel(now,view.fields.level_pct):null;
  if(!frame){waterLastTick=0;waterLastPump=null;}
  if(frame&&waterShown!==null){
    const level=view.fields.level_pct;
    view.fields.level_pct={...level,value:waterShown,valid:true,reason:'Normal',timestamp:level.valid?level.timestamp:now};
    view.criticalOK=view.fields.wall_C.valid&&view.fields.level_pct.valid;
    view.allSensorsOK=Object.values(view.fields).every(x=>x.valid);
    view.errors=Object.entries(view.fields).filter(([,x])=>!x.valid).map(([key,x])=>METRICS[key].label+': '+x.reason.toLowerCase());
  }
  $('top-date').textContent=new Date(now).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric'});
  $('source-tag').innerHTML=icon(source==='demo'?'flask':'chip')+(source==='demo'?'Mode demo':'Data perangkat');$('source-tag').classList.toggle('demo',source==='demo');
  $('device-label').textContent=status.deviceName;$('sidebar-device').textContent=status.deviceName;
  for(const [key,spec] of Object.entries(METRICS)){
    const f=view.fields[key],card=document.querySelector('[data-metric="'+key+'"]'),shown=key==='level_pct'&&waterShown!==null?waterShown:f.value;
    $(key).textContent=format(shown,key==='level_pct');
    $(key+'_status').textContent=f.valid?key==='level_pct'&&shown<=20?'Air rendah · perlu diperiksa':source==='demo'?'Data simulasi':'Pembacaan valid':!frame?'Menunggu pembacaan':f.reason;
    card.classList.toggle('error',!!frame&&!f.valid);
    card.setAttribute('aria-label',spec.label+': '+(shown!==null?format(shown)+' '+spec.unit:!frame?'Menunggu pembacaan':f.reason));
  }
  $('tank-fill').style.width=(waterShown??0)+'%';
  const count=Object.values(view.fields).filter(f=>f.valid).length;
  const hasData=!!frame,good=count===4;
  $('system-label').textContent=!hasData?'Menunggu pembacaan':good?'Pembacaan sensor normal':'Pembacaan perlu diperiksa';
  $('system-indicator').className='status-indicator '+(!hasData?'':good?'ok':'bad');
  $('last-updated').textContent=view.timestampValid?'Pembaruan '+ageText(view.timestamp,now):'Belum ada data';
  $('sidebar-state').textContent=source==='demo'?'Mode demo':!status.configured?'Belum dikonfigurasi':!status.authenticated?'Operator belum masuk':requestError?'Koneksi bermasalah':hasData?'Melalui ThingsBoard':'Menunggu telemetry';
  $('health-count').textContent=count+' dari 4 pembacaan valid';$('health-description').textContent=!frame?'Menunggu pembaruan perangkat.':good?'Semua nilai berada dalam rentang.':'Lihat sensor yang perlu diperiksa.';
  $('sensor-summary').textContent=count+'/4 pembacaan valid';$('sensor-summary').className='badge '+(!frame?'neutral':good?'':'danger');
  $('nav-alert').hidden=!frame||good;$('nav-alert').textContent=String(4-count);
  $('connection-title').textContent=source==='demo'?'Generator simulasi':'Perangkat ESP32';
  $('connection-description').textContent=source==='demo'?(demoPaused?'Simulasi sedang dijeda.':'Data contoh diperbarui setiap 2 detik.'):'Pembaruan melalui ThingsBoard.';
  $('connection-badge').textContent=source==='demo'?'Demo':!frame?'Menunggu':requestError?'Terganggu':good?'Terhubung':'Periksa data';
  $('connection-badge').className='badge '+(source==='demo'?'warning':requestError?'danger':!frame?'neutral':'');
  if(pumpPending&&view.operatorStop===!pumpPending.enabled){pumpPending=null;clearTimeout(pumpTimer);}
  const known=view.pumpValid,on=known&&view.pump;
  const pending=pumpPending!==null,stopped=pending?!pumpPending.enabled:view.operatorStop===true;
  $('pump-title').textContent=pending?'Menunggu laporan perangkat':stopped?'Pompa dimatikan manual':known?(on?'Membasahi dinding':'Pompa tidak aktif'):'Menunggu perangkat';
  $('pump-badge').textContent=pending?'Menunggu':stopped?'Stop manual':known?(on?'Menyala':'Mati'):'Belum diketahui';
  $('pump-badge').className='badge '+(pending||!known?'neutral':stopped?'warning':on?'':'neutral');
  $('pump-description').textContent=pending?'Perintah dikirim ke ESP32. Status diperbarui setelah telemetri berikutnya.':stopped?'Pompa tidak menyala otomatis sampai diaktifkan kembali.':!known?'Status pompa belum ada atau sudah terlambat.':source==='demo'?'Status keluaran pada simulasi.':'Status keluaran yang dilaporkan ESP32.';
  $('pump-orb').className='pump-orb '+(!known?'unknown':on?'on':'');
  $('pump-mode').textContent=pending?'Menunggu':stopped?'Manual (stop)':view.modeValid?(view.mode==='AUTO'?'Otomatis':'Manual'):'Belum tersedia';
  const pumpControl=$('pump-toggle'),canControl=source==='live'&&status.configured&&status.authenticated,waiting=!view.operatorStopValid;
  pumpControl.hidden=!canControl;
  if(canControl){
    pumpControl.textContent=pumpBusy||pending?'Menunggu perangkat…':waiting?'Menunggu data perangkat':stopped?'Aktifkan otomatis':'Matikan pompa';
    pumpControl.disabled=pumpBusy||pending||waiting;
    pumpControl.title=waiting?'Kontrol manual aktif setelah ESP32 mengirim operator_stop terbaru. Periksa firmware dan koneksi perangkat.':stopped?'Kembalikan kontrol pompa ke mode otomatis':'Matikan pompa sampai diaktifkan kembali';
  }
  const flow=freshFlag('flow_fault',now);$('flow-state').textContent=flow===null?'Belum tersedia':flow?'Gangguan':'Tidak ada alarm';
  $('pump-age').textContent=ageText(frame?.fieldTimestamps?frame.fieldTimestamps.pump:frame?Date.parse(frame.timestamp):null,now);
  const value=view.fields[selected].value;$('chart-current').textContent=value===null?'—':format(value)+' '+METRICS[selected].unit;
  const sensorSignature=JSON.stringify(view.fields);
  if(sensorSignature!==lastRenderSignature||page==='sensor'){
    $('sensor-rows').innerHTML=Object.entries(METRICS).map(([k,s])=>{const f=view.fields[k];return '<tr><td>'+escape(s.label)+'</td><td>'+(f.valid?format(f.value,k==='level_pct')+' '+escape(s.unit):'—')+'</td><td>'+badge(!frame?'Menunggu':f.valid?'Normal':f.reason,!frame?'neutral':f.valid?'':'danger')+'</td><td>'+escape(ageText(f.timestamp,now))+'</td></tr>';}).join('');
    lastRenderSignature=sensorSignature;
  }
  $('footer-state').textContent=source==='demo'?'Mode demo · data simulasi':'Pemantauan perangkat · pembacaan 5 detik';
  conditionEvents(now);renderBanner();
}
function renderEvents(){
  $('events').innerHTML=events.length?events.map(e=>'<div class="event-row">'+icon('activity')+'<div><strong>'+escape(e.title)+'</strong><small>'+escape(e.detail)+'</small></div><time>'+clock(e.at)+'</time></div>').join(''):'<p class="events-empty">Belum ada perubahan kondisi yang tercatat.</p>';
}
function historyGroups(){
  return groupRecords(records).filter(g=>filter==='all'||g.status===filter);
}
function renderHistory(){
  const groups=historyGroups(),pages=Math.ceil(groups.length/12);
  pageIndex=Math.max(0,Math.min(pageIndex,Math.max(0,pages-1)));
  const visible=groups.slice(pageIndex*12,pageIndex*12+12);
  $('history-rows').innerHTML=visible.map(g=>{
    const cells=Object.keys(METRICS).map(k=>{const r=g.fields[k];return '<td>'+(r?.valid?format(r.value,k==='level_pct')+' '+escape(METRICS[k].unit):'—')+'</td>';}).join('');
    const p=g.fields.pump;
    return '<tr><td>'+escape(dateTime(g.ts))+'</td>'+cells+'<td>'+(p?.valid?badge(p.value?'Menyala':'Mati',p.value?'':'neutral'):'—')+'</td><td>'+badge(g.status==='valid'?'Valid':g.status==='invalid'?'Tidak valid':'Parsial',g.status==='valid'?'':g.status==='invalid'?'danger':'neutral')+'</td></tr>';
  }).join('');
  $('history-empty').hidden=groups.length>0;
  $('history-count').textContent=groups.length.toLocaleString('id-ID')+' waktu pembacaan';
  $('page-count').textContent=groups.length?'Halaman '+(pageIndex+1)+' dari '+pages:'0 pembacaan';
  $('prev-page').disabled=pageIndex===0;$('next-page').disabled=pageIndex>=pages-1;
  $('export').disabled=groups.length===0;
  $('history-description').textContent=source==='demo'?'Data simulasi pada sesi ini.':'Riwayat pengukuran dari ThingsBoard; waktu ditampilkan dalam WIB.';
  $('history-warning').hidden=!historyError&&!truncated;
  $('history-warning').textContent=historyError||(truncated?'Riwayat dibatasi 2.000 titik per parameter. Pilih rentang lebih pendek untuk melihat data lebih lengkap.':'');
}
function renderChart(){
  const spec=METRICS[selected],now=Date.now();
  chartPoints=records.filter(r=>r.field===selected&&r.ts>=now-range&&r.ts<=now+5000);
  const valid=chartPoints.filter(r=>r.valid);
  $('chart-empty').hidden=valid.length>0;
  $('chart-subtitle').textContent=spec.label+' · '+(source==='demo'?'data simulasi':'ThingsBoard');
  $('legend-label').textContent=spec.label;$('legend-dot').style.background=spec.color;
  $('history-limit-note').hidden=!truncated;
  if(!valid.length){$('chart').innerHTML='<title id="chart-title">'+escape(spec.label)+': belum ada data valid</title>';$('chart-summary').textContent=historyError?'Riwayat belum berhasil dimuat':'Belum ada pembacaan valid';return;}
  const width=Math.max(300,$('chart').clientWidth||760),height=$('chart').clientHeight||240;
  $('chart').setAttribute('viewBox','0 0 '+width+' '+height);
  const left=44,right=17,top=17,bottom=36;
  const values=valid.map(p=>p.value),pad=selected.includes('pct')?3:1;
  let low=Math.floor(Math.min(...values)-pad),high=Math.ceil(Math.max(...values)+pad);
  if(selected.includes('pct')){low=Math.max(0,low);high=Math.min(100,high);}if(high<=low)high=low+1;
  const start=now-range,end=now;
  const x=t=>left+(t-start)*(width-left-right)/(end-start),y=v=>height-bottom-(v-low)*(height-top-bottom)/(high-low);
  chartLayout={width,height,left,right,start,end,x,y};
  let html='<title id="chart-title">'+escape(spec.label)+' · '+(source==='demo'?'simulasi':'ThingsBoard')+'</title><defs><linearGradient id="chart-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="'+spec.color+'" stop-opacity=".15"/><stop offset="100%" stop-color="'+spec.color+'" stop-opacity="0"/></linearGradient></defs>';
  for(let i=0;i<4;i++){
    const v=low+(high-low)*i/3,yy=y(v);
    html+='<line x1="'+left+'" x2="'+(width-right)+'" y1="'+yy+'" y2="'+yy+'" stroke="#e7eee2" stroke-dasharray="3 5"/><text x="'+(left-10)+'" y="'+(yy+4)+'" text-anchor="end" fill="#6f8268" font-size="11">'+(selected.includes('pct')?v.toFixed(0):v.toFixed(1))+'</text>';
  }
  let segments=[],segment=[];
  for(const p of chartPoints){if(p.valid){if(segment.length&&p.ts-segment.at(-1).ts>Math.max(STALE_MS,range/100)){segments.push(segment);segment=[];}segment.push(p);}else if(segment.length){segments.push(segment);segment=[];}}
  if(segment.length)segments.push(segment);
  for(const points of segments){
    const step=Math.max(1,Math.ceil(points.length/500));
    const reduced=points.filter((_,i)=>i%step===0||i===points.length-1);
    const line=reduced.map((p,i)=>(i?'L':'M')+x(p.ts).toFixed(1)+','+y(p.value).toFixed(1)).join(' ');
    const last=reduced.at(-1),first=reduced[0];
    if(reduced.length>1)html+='<path d="'+line+' L'+x(last.ts)+','+(height-bottom)+' L'+x(first.ts)+','+(height-bottom)+' Z" fill="url(#chart-fade)"/><path d="'+line+'" stroke="'+spec.color+'" stroke-width="2.2" fill="none" stroke-linejoin="round" stroke-linecap="round"/>';
    else html+='<circle cx="'+x(first.ts)+'" cy="'+y(first.value)+'" r="3" fill="'+spec.color+'"/>';
  }
  const last=valid.at(-1);
  html+='<circle cx="'+x(last.ts)+'" cy="'+y(last.value)+'" r="3.5" fill="'+spec.color+'" stroke="white" stroke-width="2"/>';
  for(let i=0;i<3;i++){const t=start+range*i/2;html+='<text x="'+x(t)+'" y="'+(height-10)+'" text-anchor="'+(i===0?'start':i===2?'end':'middle')+'" fill="#72876b" font-size="11">'+clock(t).slice(0,5)+'</text>';}
  html+='<line id="hover-line" x1="0" x2="0" y1="'+top+'" y2="'+(height-bottom)+'" stroke="#b4c7a9" stroke-dasharray="3 3" visibility="hidden"/>';
  $('chart').innerHTML=html;
  $('chart-summary').textContent='Min '+format(Math.min(...values))+' · Maks '+format(Math.max(...values))+' '+spec.unit+' · '+valid.length.toLocaleString('id-ID')+' titik';
}
function renderSettings(){
  $('settings-device').textContent=status.deviceName;
  $('use-live').classList.toggle('selected',source==='live');$('use-demo').classList.toggle('selected',source==='demo');
  $('use-live').setAttribute('aria-pressed',source==='live');$('use-demo').setAttribute('aria-pressed',source==='demo');
  $('demo-controls').hidden=source!=='demo';
  $('setup-badge').textContent=!statusLoaded?'Memeriksa':statusError?'Server belum diakses':status.configured?'Konfigurasi lengkap':'Belum lengkap';
  $('setup-badge').className='badge '+(status.configured?'':'warning');
  $('setup-description').textContent=status.configured?'Konfigurasi server tersedia. Masuk untuk mulai membaca data perangkat.':'Isi konfigurasi pada hosting untuk menerima data sebenarnya. Mode demo dapat digunakan selama persiapan.';
  $('session-state').textContent=status.authenticated?'Sudah masuk':'Belum masuk';
  $('settings-login').hidden=status.authenticated;$('logout').hidden=!status.authenticated;
  $('session-button').setAttribute('aria-label',status.authenticated?'Buka pengaturan operator':'Masuk ke dashboard');
  $('session-button').title=status.authenticated?'Pengaturan operator':'Masuk ke dashboard';
  const missing=status.missing||[];
  const configRows=[['THINGSBOARD_URL','THINGSBOARD_URL'],['THINGSBOARD_DEVICE_ID','THINGSBOARD_DEVICE_ID'],['THINGSBOARD_API_KEY / THINGSBOARD_JWT','THINGSBOARD_API_KEY'],['DASHBOARD_PASSWORD','DASHBOARD_PASSWORD'],['SESSION_SECRET','SESSION_SECRET']];
  $('config-checklist').innerHTML=configRows.map(([label,prefix])=>{const ready=statusLoaded&&!statusError&&!missing.some(m=>m.startsWith(prefix));return '<div class="checklist-row '+(ready?'ready':'')+'"><code>'+label+'</code><span>'+(!statusLoaded?'Memeriksa':statusError?'Belum diperiksa':ready?'Tersedia':'Perlu diisi')+'</span></div>';}).join('');
  if(missing.some(m=>m==='Konfigurasi ThingsBoard tidak valid'))$('config-checklist').insertAdjacentHTML('beforeend','<p class="form-error">Periksa format URL, UUID perangkat, kredensial, atau pemetaan key pada server.</p>');
}
function openLogin(){
  if(!status.configured){location.hash='pengaturan';toast('Lengkapi konfigurasi hosting terlebih dahulu. Mode demo sudah bisa digunakan.');return;}
  $('login-error').hidden=true;$('dashboard-password').value='';$('login-dialog').showModal();$('dashboard-password').focus();
}
$('login-form').addEventListener('submit',async event=>{
  event.preventDefault();$('login-submit').disabled=true;$('login-error').hidden=true;
  const password=$('dashboard-password').value;$('dashboard-password').value='';
  try{await api('/api/login',{method:'POST',body:JSON.stringify({password})});$('login-dialog').close();resetData();source='live';await checkStatus();toast('Berhasil masuk. Menunggu pembacaan perangkat.');}
  catch(e){$('login-error').textContent=e.message;$('login-error').hidden=false;$('dashboard-password').focus();}
  finally{$('login-submit').disabled=false;}
});
$('close-login').addEventListener('click',()=>$('login-dialog').close());
$('settings-login').addEventListener('click',openLogin);
$('session-button').addEventListener('click',()=>status.authenticated?location.hash='pengaturan':openLogin());
$('logout').addEventListener('click',async()=>{
  try{await api('/api/logout',{method:'POST',body:'{}'});resetData();status.authenticated=false;renderSettings();renderHistory();renderChart();render();toast('Sesi operator telah diakhiri.');}
  catch(e){toast(e.message);}
});
$('pump-toggle').addEventListener('click',async()=>{
  if(source!=='live'||!status.configured){toast('Kontrol manual hanya tersedia untuk data perangkat.');return;}
  if(!status.authenticated){openLogin();return;}
  if(!view.operatorStopValid){toast('Telemetri kontrol manual belum tersedia. Pastikan firmware baru berjalan dan perangkat online.');return;}
  if(pumpBusy||pumpPending)return;
  const enabled=view.operatorStop===true;
  pumpBusy=true;render();
  try{
    await api('/api/pump',{method:'POST',body:JSON.stringify({enabled})});
    pumpPending={enabled};
    clearTimeout(pumpTimer);pumpTimer=setTimeout(()=>{pumpPending=null;render();toast('Perangkat belum melaporkan perubahan. Periksa status pompa.');},10000);
    toast(enabled?'Perintah aktif otomatis dikirim. Menunggu laporan perangkat.':'Perintah matikan pompa dikirim. Menunggu laporan perangkat.');
    nextPoll=0;setTimeout(()=>{nextPoll=0;pollLive();},2500);
  }catch(e){
    toast(e.message);
    if(e.status===401){status.authenticated=false;renderSettings();openLogin();}
  }finally{pumpBusy=false;render();}
});
$('banner-action').addEventListener('click',()=>{
  if(source==='demo'){setSource('live');return;}
  if(statusError){checkStatus();return;}
  if(!status.configured){setSource('demo');return;}
  if(!status.authenticated){openLogin();return;}
  if(requestError){pollLive();return;}
  location.hash='sensor';
});
$('use-demo').addEventListener('click',()=>{setSource('demo');location.hash='ringkasan';});
$('use-live').addEventListener('click',()=>{setSource('live');location.hash='ringkasan';});
$('scenario').addEventListener('change',event=>{scenario=event.target.value;controller=new PumpController();demoPaused=false;$('pause-demo').textContent='Jeda simulasi';sampleDemo();render();});
$('pause-demo').addEventListener('click',()=>{demoPaused=!demoPaused;$('pause-demo').textContent=demoPaused?'Lanjutkan simulasi':'Jeda simulasi';if(!demoPaused)sampleDemo();render();toast(demoPaused?'Simulasi dijeda. Data akan ditandai terlambat setelah 15 detik.':'Simulasi dilanjutkan.');});
$('reset-demo').addEventListener('click',()=>{resetData();source='live';setSource('demo');toast('Simulasi dikembalikan ke kondisi awal.');});
async function changeRange(value){
  range=Number(value);$('chart-window').value=String(range);$('history-window').value=String(range);
  generation++;liveAbort?.abort();historyAbort?.abort();pollBusy=false;historyBusy=false;records=[];truncated=false;pageIndex=0;historyError='';
  if(source==='demo'){seedDemo();if(frame)records=mergeRecords(records,recordsFromFrame(frame),Date.now()-range,Date.now());}
  else {nextPoll=0;pollLive();await loadHistory();}
  renderHistory();renderChart();
}
$('chart-window').addEventListener('change',e=>changeRange(e.target.value));
$('history-window').addEventListener('change',e=>changeRange(e.target.value));
$('history-filter').addEventListener('change',e=>{filter=e.target.value;pageIndex=0;renderHistory();});
$('prev-page').addEventListener('click',()=>{pageIndex--;renderHistory();});
$('next-page').addEventListener('click',()=>{pageIndex++;renderHistory();});
document.querySelectorAll('.metric-tab').forEach(button=>button.addEventListener('click',()=>{
  selected=button.dataset.field;document.querySelectorAll('.metric-tab').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',b===button);});renderChart();render();
}));
$('export').addEventListener('click',()=>{
  const times=new Set(historyGroups().map(g=>g.ts)),exported=records.filter(r=>times.has(r.ts));
  if(!exported.length){toast('Belum ada data untuk diekspor.');return;}
  const url=URL.createObjectURL(new Blob([recordsCSV(exported,source==='demo'?'demo':'thingsboard')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='CondensaCool_'+(source==='demo'?'Demo':'ThingsBoard')+'_'+new Date().toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast(exported.length.toLocaleString('id-ID')+' titik data diekspor. Waktu CSV menggunakan UTC.');
});
$('clear-events').addEventListener('click',()=>{events=[];renderEvents();toast('Catatan sesi dibersihkan.');});
$('refresh').addEventListener('click',async()=>{
  if(source==='demo'){if(demoPaused)toast('Lanjutkan simulasi untuk memperbarui data.');else{sampleDemo();render();toast('Data demo diperbarui.');}return;}
  $('refresh').disabled=true;
  try{await checkStatus();if(!status.configured)toast('Konfigurasi perangkat belum lengkap.');else if(!status.authenticated)openLogin();else{await Promise.all([pollLive(),loadHistory()]);toast(requestError||historyError||'Pembacaan diperbarui.');}}
  finally{$('refresh').disabled=false;}
});
$('chart').addEventListener('pointermove',event=>{
  if(!chartPoints.length||!chartLayout)return;
  const rect=$('chart').getBoundingClientRect(),px=(event.clientX-rect.left)*chartLayout.width/rect.width;
  const ts=chartLayout.start+(px-chartLayout.left)*range/(chartLayout.width-chartLayout.left-chartLayout.right);
  let nearest=chartPoints[0];for(const p of chartPoints)if(Math.abs(p.ts-ts)<Math.abs(nearest.ts-ts))nearest=p;
  const tip=$('chart-tooltip');tip.hidden=false;tip.textContent=clock(nearest.ts)+' WIB · '+(nearest.valid?format(nearest.value)+' '+METRICS[selected].unit:'Pembacaan tidak valid');
  tip.style.left=Math.max(4,Math.min(rect.width-180,event.clientX-rect.left-75))+'px';tip.style.top='8px';
  const line=$('hover-line');if(line){const x=chartLayout.x(nearest.ts);line.setAttribute('x1',x);line.setAttribute('x2',x);line.setAttribute('visibility','visible');}
});
$('chart').addEventListener('pointerleave',()=>{$('chart-tooltip').hidden=true;$('hover-line')?.setAttribute('visibility','hidden');});
document.querySelector('.skip-link').addEventListener('click',event=>{event.preventDefault();$('main').focus();$('main').scrollIntoView();});
window.addEventListener('hashchange',route);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&source==='live'){nextPoll=0;pollLive();}});
window.addEventListener('online',()=>{nextPoll=0;pollLive();});
new ResizeObserver(()=>{if(page==='ringkasan')renderChart();}).observe(document.querySelector('.chart-area'));
route();renderEvents();renderSettings();renderHistory();render();checkStatus();
setInterval(()=>{
  const now=Date.now();
  if(source==='demo'&&!demoPaused&&now-demoLast>=2000)sampleDemo();
  if(source==='live'&&!document.hidden){if(now>=nextPoll)pollLive();if(['ringkasan','riwayat'].includes(page)&&now>=nextHistory)loadHistory();}
  render();
},1000);
