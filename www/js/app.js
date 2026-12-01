/* HWƐ Sentinel v2.0.2 — Medase Unitelle LLC
   On-device dashcam co-pilot. Demo mode works without a camera. */
(() => {
'use strict';

const $ = id => document.getElementById(id);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const esc = s => String(s??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nowTxt = (d=new Date()) => d.toLocaleString('en-US', {timeZone:'America/Detroit', hour:'numeric', minute:'2-digit'});
const dateTxt = (d=new Date()) => d.toLocaleDateString('en-US', {timeZone:'America/Detroit', weekday:'long', month:'short', day:'numeric', year:'numeric'});

const NATIVE = !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
const CAP = window.Capacitor && Capacitor.Plugins || {};

const PRESETS = {
  viidure: {
    ip:'192.168.60.1', stream:'rtsp://192.168.60.1:554',
    info:'/app/getproductinfo', list:'/app/getfilelist?folder=loop&start=0&end=49',
    snap:'/app/snapshot', rec:v=>'/app/setparamvalue?param=rec&value='+v, lock:'/app/lockvideo',
    media:'/app/getmediainfo', attr:'/app/getdeviceattr',
    cam: c => '/app/setparamvalue?param=cam&value='+c
  },
  hisnet: {
    ip:'192.168.60.1', stream:'rtsp://192.168.60.1:554/livestream/1',
    info:'/cgi-bin/hisnet/getdeviceattr.cgi', list:'/cgi-bin/hisnet/getfilelist.cgi',
    snap:'/cgi-bin/hisnet/getsnap.cgi', rec:v=>'/cgi-bin/hisnet/workmodecmd.cgi?cmd='+(v?'start':'stop'),
    lock:'/cgi-bin/hisnet/setworkmodeparam.cgi',
    media:'/cgi-bin/hisnet/getworkmode.cgi', attr:'/cgi-bin/hisnet/getdeviceattr.cgi',
    cam: c => '/cgi-bin/hisnet/setworkmodeparam.cgi?-type=CAM&-value='+c
  },
  novatek: {
    ip:'192.168.1.254', stream:'http://192.168.1.254:8192',
    info:'/?custom=1&cmd=3014', list:'/?custom=1&cmd=3015',
    snap:'/?custom=1&cmd=1001', rec:v=>'/?custom=1&cmd=2001&par='+v, lock:'/?custom=1&cmd=2017',
    media:'/?custom=1&cmd=3012', attr:'/?custom=1&cmd=3014',
    cam: c => '/?custom=1&cmd=3027&par='+c
  },
  jieli: {
    ip:'192.168.1.1', stream:'',
    info:':8080/', list:':8080/',
    snap:':8080/', rec:()=>':8080/', lock:':8080/',
    media:':8080/', attr:':8080/info',
    cam: () => ':8080/'
  },
  ddpai: {
    ip:'192.168.0.1', stream:'rtsp://192.168.0.1:554/liveRTSP/av4',
    info:'/vcam/cmd.cgi?cmd=API_RequestSessionID', list:'/vcam/cmd.cgi?cmd=API_RequestFileList',
    snap:'/vcam/cmd.cgi?cmd=API_RequestSnapshot', rec:()=>'/vcam/cmd.cgi?cmd=API_RequestSessionID',
    lock:'/vcam/cmd.cgi?cmd=API_RequestSessionID',
    media:'/vcam/cmd.cgi?cmd=API_RequestSessionID', attr:'/vcam/cmd.cgi?cmd=API_RequestSessionID',
    cam: () => '/vcam/cmd.cgi?cmd=API_RequestSessionID'
  }
};

const CHANS = ['front','rear','cabin','side'];
const DEMO_IMGS = {front:'img/front-32.jpg', rear:'img/rear.jpg', cabin:'img/cabin.jpg', side:'img/side.jpg'};
const PROBES = ['/app/getproductinfo','/app/getdeviceattr','/app/getmediainfo','/?custom=1&cmd=3014','/?custom=1&cmd=3012','/cgi-bin/hisnet/getdeviceattr.cgi','/'];

const S = {
  connected:false, rec:true, recT:0, speed:0, trip:0, g:0, maxG:0, lastHit:0,
  cam:'front', night:false, events:[], score:null, base:'',
  gps:false, motion:false, lat:42.3314, lng:-83.0458, hdg:null, maxSpd:0,
  units: 'both', keepAwake:true, onDeviceAI:true,
  model:null, aiReady:false, sd:null, peakPack:null,
  health:{front:'unknown',rear:'unknown',cabin:'unknown',side:'unknown'},
  clips:[], filter:'all'
};
let P = PRESETS.viidure;
let TRIP = {id:Date.now()};
let wakeLock = null;

/* ---------- settings ---------- */
function loadSettings(){
  try{
    const o = JSON.parse(localStorage.getItem('hwe-settings')||'{}');
    if(o.units) S.units = o.units;
    if(typeof o.keepAwake==='boolean') S.keepAwake=o.keepAwake;
    if(typeof o.onDeviceAI==='boolean') S.onDeviceAI=o.onDeviceAI;
    if(o.ip) $('ip').value=o.ip;
    if(o.stream) $('stream').value=o.stream;
    if(o.ssid) $('ssid').value=o.ssid;
    if(o.preset) $('preset').value=o.preset;
  }catch(e){}
}
function saveSettings(){
  try{localStorage.setItem('hwe-settings', JSON.stringify({
    units:S.units, keepAwake:S.keepAwake, onDeviceAI:S.onDeviceAI,
    ip:$('ip').value, stream:$('stream').value, ssid:$('ssid').value, preset:$('preset').value
  }))}catch(e){}
}

/* ---------- units ---------- */
function mphToKmh(v){return v*1.60934}
function miToKm(v){return v*1.60934}
function fmtSpeed(mph){
  const m=Math.round(Math.max(0,mph)), k=Math.round(mphToKmh(Math.max(0,mph)));
  if(S.units==='kph') return {n:k, u:'KM/H', t:k+' km/h'};
  if(S.units==='both') return {n:m, u:'MPH', t:m+' mph  ·  '+k+' km/h'};
  return {n:m, u:'MPH', t:m+' mph'};
}
function fmtTrip(miles){
  const mi=miles.toFixed(1), km=miToKm(miles).toFixed(1);
  if(S.units==='kph') return km+' km';
  if(S.units==='both') return mi+' mi  ·  '+km+' km';
  return mi+' mi';
}
function fmtGap(meters, speedMph){
  const m=Math.round(meters);
  const ft=Math.round(meters*3.28084);
  const mps=(speedMph||0)*0.44704;
  const sec=mps>1 ? (meters/mps) : null;
  const gap=sec!=null ? sec.toFixed(1)+' s  ·  ' : '';
  if(S.units==='kph') return gap+m+' m';
  if(S.units==='both') return gap+m+' m  ·  '+ft+' ft';
  return gap+ft+' ft';
}

/* ---------- toast / logs ---------- */
function toast(t){
  const el=$('toast'); el.textContent=t; el.classList.add('show');
  clearTimeout(toast.h); toast.h=setTimeout(()=>el.classList.remove('show'), 3200);
}
function clog(t, kind){
  const d=document.createElement('div');
  d.style.color = kind==='ok'?'#3ee08f':kind==='bad'?'#ff8a96':'';
  d.textContent=new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'})+'  '+t;
  $('clog').prepend(d);
}
function sayUI(who, text, en){
  const div=document.createElement('div');
  div.className='mbox '+(who==='me'?'me':'ai');
  div.innerHTML=`<div class="lang">${esc(who==='me'?'You':'Hwɛ')}</div>${esc(text)}${en?`<div class="en">${esc(en)}</div>`:''}`;
  $('thread').appendChild(div);
  div.scrollIntoView({block:'nearest'});
}

/* ---------- IndexedDB ---------- */
const DB={p:null,
  open(){return this.p||(this.p=new Promise((res,rej)=>{
    const r=indexedDB.open('hwe',2);
    r.onupgradeneeded=()=>{
      const d=r.result;
      if(!d.objectStoreNames.contains('tiles')) d.createObjectStore('tiles');
      if(!d.objectStoreNames.contains('trips')) d.createObjectStore('trips',{keyPath:'id'});
      if(!d.objectStoreNames.contains('packs')) d.createObjectStore('packs',{keyPath:'id'});
    };
    r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
  }))},
  async run(st,mode,fn){const d=await this.open();return new Promise((res,rej)=>{const q=fn(d.transaction(st,mode).objectStore(st));q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})},
  get(st,k){return this.run(st,'readonly',o=>o.get(k))},
  put(st,v,k){return this.run(st,'readwrite',o=>k===undefined?o.put(v):o.put(v,k))},
  all(st){return this.run(st,'readonly',o=>o.getAll())},
  del(st,k){return this.run(st,'readwrite',o=>o.delete(k))},
  count(st){return this.run(st,'readonly',o=>o.count())},
  clear(st){return this.run(st,'readwrite',o=>o.clear())}
};

/* ---------- camera HTTP ---------- */
async function cam(path, base){
  const url=(base||S.base)+path;
  if(CAP.CapacitorHttp){
    const r=await CAP.CapacitorHttp.get({url, connectTimeout:3000, readTimeout:5000});
    return typeof r.data==='string'?r.data:JSON.stringify(r.data);
  }
  const ac=new AbortController(); const t=setTimeout(()=>ac.abort(), 4000);
  try{const r=await fetch(url,{signal:ac.signal}); return await r.text()}
  finally{clearTimeout(t)}
}
async function camBlob(url){
  if(CAP.CapacitorHttp){
    const r=await CAP.CapacitorHttp.get({url, responseType:'blob', connectTimeout:4000, readTimeout:8000});
    if(r.data instanceof Blob) return r.data;
    if(typeof r.data==='string' && r.data.startsWith('data:')){
      const a=await fetch(r.data); return await a.blob();
    }
    // base64?
    if(typeof r.data==='string'){
      try{
        const bin=atob(r.data); const arr=new Uint8Array(bin.length);
        for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
        return new Blob([arr]);
      }catch(e){}
    }
  }
  const r=await fetch(url); return await r.blob();
}

let LAN = {ip:'', gateway:'', ssid:'', netmask:'', prefix:null, bound:false, error:''};
let LAST_TEST = '';

const KNOWN_CAM_IPS = ['192.168.60.1','192.168.169.1','192.168.1.254','192.168.1.1','192.168.0.1','192.168.42.1','10.0.0.1'];

const HTTP_PROBES = [
  {family:'viidure', method:'GET', path:'/app/getproductinfo'},
  {family:'viidure', method:'GET', path:'/app/getdeviceattr'},
  {family:'viidure', method:'GET', path:'/app/getmediainfo'},
  {family:'viidure', method:'GET', path:'/app/getstorageinfo'},
  {family:'viidure', method:'GET', path:'/app/getsdinfo'},
  {family:'viidure', method:'GET', path:'/app/capability'},
  {family:'viidure', method:'GET', path:'/app/snapshot'},
  {family:'novatek', method:'GET', path:'/?custom=1&cmd=3014'},
  {family:'novatek', method:'GET', path:'/?custom=1&cmd=3012'},
  {family:'novatek', method:'GET', path:'/?custom=1&cmd=3015'},
  {family:'novatek', method:'GET', path:'/?custom=1&cmd=1001'},
  {family:'novatek', method:'GET', path:':8192/', note:'Novatek HTTP live :8192'},
  {family:'hisnet',  method:'GET', path:'/cgi-bin/hisnet/getdeviceattr.cgi'},
  {family:'hisnet',  method:'GET', path:'/cgi-bin/hisnet/getworkmode.cgi'},
  {family:'hisnet',  method:'GET', path:'/cgi-bin/hisnet/getwifi.cgi'},
  {family:'hisnet',  method:'GET', path:'/cgi-bin/hisnet/getworkstate.cgi'},
  {family:'hisnet',  method:'GET', path:'/cgi-bin/hisnet/getsnap.cgi'},
  {family:'jieli',   method:'GET', path:':8080/'},
  {family:'jieli',   method:'GET', path:':8080/info'},
  {family:'ddpai',   method:'POST', path:'/vcam/cmd.cgi?cmd=API_RequestSessionID'},
  {family:'generic', method:'GET', path:'/'},
  {family:'generic', method:'GET', path:'/status'},
  {family:'generic', method:'GET', path:'/tmpfs/auto.jpg'},
  {family:'generic', method:'GET', path:'/snapshot.jpg'}
];

const RTSP_PATHS = ['/','/live','/livestream/1','/livestream/11','/livestream/12','/live/ch00_0','/liveRTSP/av4','/stream1','/cam1/h264','/0'];

function isIpv4(s){return /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(String(s||'').trim())}
function subnetOf(ip){const p=String(ip||'').split('.'); return p.length===4?p.slice(0,3).join('.'):''}
function hostAt(ip, last){const s=subnetOf(ip); return s?s+'.'+last:''}

async function mapPool(items, limit, fn){
  const out=new Array(items.length);
  let i=0;
  const n=Math.max(1, Math.min(limit||6, items.length||1));
  async function worker(){ while(i<items.length){ const k=i++; out[k]=await fn(items[k], k); } }
  await Promise.all(Array.from({length:n}, worker));
  return out;
}

function httpUrl(ip, path){
  // path may be ":8080/foo" or "/foo"
  if(String(path).startsWith(':')) return 'http://'+ip+path;
  return 'http://'+ip+path;
}

async function httpProbe(url, opts={}){
  const t0=Date.now();
  const method=(opts.method||'GET').toUpperCase();
  const timeout=opts.timeout||2500;
  try{
    if(CAP.CapacitorHttp){
      const args={url, connectTimeout:timeout, readTimeout:timeout, headers: opts.headers||{}};
      const r=method==='POST'
        ? await CAP.CapacitorHttp.post({...args, data: opts.body||'', headers:{'Content-Type':'text/plain', ...(opts.headers||{})}})
        : await CAP.CapacitorHttp.get(args);
      const raw=typeof r.data==='string'?r.data:(r.data==null?'':JSON.stringify(r.data));
      return {url, method, ok:r.status>=200 && r.status<400, status:r.status, ms:Date.now()-t0, body:String(raw).replace(/\s+/g,' ').slice(0,200), error:''};
    }
    const ac=new AbortController(); const t=setTimeout(()=>ac.abort(), timeout);
    try{
      const r=await fetch(url,{method, signal:ac.signal, body:method==='POST'?(opts.body||''):undefined, headers:opts.headers});
      const raw=await r.text();
      return {url, method, ok:r.ok, status:r.status, ms:Date.now()-t0, body:raw.replace(/\s+/g,' ').slice(0,200), error:''};
    }finally{clearTimeout(t)}
  }catch(e){
    return {url, method, ok:false, status:0, ms:Date.now()-t0, body:'', error:String(e.message||e).slice(0,180)};
  }
}

async function rtspProbe(ip, path){
  const url='rtsp://'+ip+':554'+(path||'/');
  const payload='OPTIONS '+url+' RTSP/1.0\r\nCSeq: 1\r\nUser-Agent: HweSentinel/2.0.2\r\n\r\n';
  const t0=Date.now();
  if(CAP.CamNet && CAP.CamNet.tcpProbe){
    try{
      const r=await CAP.CamNet.tcpProbe({host:ip, port:554, payload, timeout:2000});
      const body=String(r.body||'').replace(/\s+/g,' ').slice(0,200);
      const open=!!r.open || !!r.ok;
      const status=/\bRTSP\/1.0\s+(\d+)/i.test(body)?RegExp.$1:(open?'open':'0');
      return {url, method:'OPTIONS', ok:open, status, ms:r.ms||(Date.now()-t0), body, error:r.error||'', family:'rtsp'};
    }catch(e){
      return {url, method:'OPTIONS', ok:false, status:0, ms:Date.now()-t0, body:'', error:String(e.message||e).slice(0,180), family:'rtsp'};
    }
  }
  return {url, method:'OPTIONS', ok:false, status:0, ms:Date.now()-t0, body:'', error:'RTSP probe needs the installed app', family:'rtsp'};
}

async function tcpPortProbe(ip, port, family, note){
  const url='tcp://'+ip+':'+port;
  const t0=Date.now();
  if(CAP.CamNet && CAP.CamNet.tcpProbe){
    try{
      const r=await CAP.CamNet.tcpProbe({host:ip, port, payload:'', timeout:1500});
      return {url, method:'TCP', ok:!!(r.open||r.ok), status:(r.open||r.ok)?'open':'closed', ms:r.ms||(Date.now()-t0), body:String(r.body||'').slice(0,200), error:r.error||'', family, note};
    }catch(e){
      return {url, method:'TCP', ok:false, status:0, ms:Date.now()-t0, body:'', error:String(e.message||e).slice(0,180), family, note};
    }
  }
  return {url, method:'TCP', ok:false, status:0, ms:Date.now()-t0, body:'', error:'TCP probe needs the installed app', family, note};
}

function classifyRow(row){
  if(!row || !row.ok) return null;
  const u=row.url||'';
  const b=row.body||'';
  if(row.family==='rtsp' || /^rtsp:/i.test(u)){
    if(/RTSP\/1.0\s+(200|401|403|404)/i.test(b) || row.status==='200' || row.status===200) return 'rtsp';
    if(row.ok && (row.status==='open' || row.status==='open')) return 'rtsp-port';
    return null;
  }
  if(/\/app\/(getproductinfo|getdeviceattr|getmediainfo|getstorageinfo|getsdinfo|capability|snapshot)/i.test(u)){
    if(/result|info|model|softver|uuid|soc|camnum/i.test(b) || (row.status>=200 && row.status<300 && b && !/not found|404/i.test(b))) return 'viidure';
  }
  if(/custom=1&cmd=/i.test(u) || /:8192\//.test(u)){
    if(row.status>=200 && row.status<400) return 'novatek';
  }
  if(/cgi-bin\/hisnet/i.test(u)){
    if(row.status>=200 && row.status<400) return 'hisnet';
  }
  if(/vcam\/cmd\.cgi/i.test(u)){
    if(row.status>=200 && row.status<400) return 'ddpai';
  }
  if(/:8080\//.test(u) && row.status>=200 && row.status<400) return 'jieli';
  if(/model|softver|soc|uuid|Novatek|HISILICON|hisnet|Viidure|"result"\s*:/i.test(b)) return 'generic';
  return null;
}

function familyScore(fam, row){
  if(!fam) return 0;
  if(fam==='viidure'||fam==='hisnet'||fam==='novatek'||fam==='ddpai'||fam==='jieli') return 10;
  if(fam==='rtsp') return 8;
  if(fam==='rtsp-port') return 4;
  if(fam==='generic') return 3;
  return 1;
}

async function refreshLan(opts={}){
  const bind=opts.bind!==false;
  if(CAP.CamNet && (CAP.CamNet.lanInfo || CAP.CamNet.bindWifi)){
    try{
      const r=bind && CAP.CamNet.bindWifi ? await CAP.CamNet.bindWifi() : await CAP.CamNet.lanInfo();
      LAN={
        ip:r.ip||'', gateway:r.gateway||'', ssid:r.ssid||'', netmask:r.netmask||'',
        prefix:r.prefix==null?null:r.prefix, bound:!!r.bound, error:r.error||''
      };
    }catch(e){ LAN.error=String(e.message||e); }
  }
  const line=$('lanLine');
  if(line){
    const bits=[];
    if(LAN.ip) bits.push('Phone '+LAN.ip);
    if(LAN.gateway) bits.push('Gateway '+LAN.gateway);
    if(LAN.ssid) bits.push('Wi-Fi '+LAN.ssid);
    if(LAN.bound) bits.push('Wi-Fi bound');
    if(!bits.length) bits.push(NATIVE?'Could not read Wi-Fi info yet. Join the camera network, then reopen Health.':'Wi-Fi gateway is read in the installed app.');
    if(LAN.error) bits.push('('+LAN.error+')');
    line.textContent=bits.join('  ·  ');
  }
  // Prefill camera IP with the live gateway when the field is empty or still a default from another subnet
  const cur=($('ip').value||'').trim();
  if(LAN.gateway && isIpv4(LAN.gateway)){
    const savedOnThisNet=isIpv4(cur) && subnetOf(cur)===subnetOf(LAN.gateway);
    const isFactoryDefault=!cur || KNOWN_CAM_IPS.includes(cur);
    if(!savedOnThisNet && (isFactoryDefault || !isIpv4(cur))){
      $('ip').value=LAN.gateway;
      const st=$('stream').value.trim();
      if(!st || /192\.168\.(169\.1|1\.254|60\.1)/.test(st)){
        $('stream').value='rtsp://'+LAN.gateway+':554';
      }
    }
  }
  return LAN;
}

function discoverHosts(){
  const out=[];
  const add=ip=>{ if(isIpv4(ip) && !out.includes(ip)) out.push(ip); };
  const typed=($('ip').value||'').trim();
  add(typed);
  add(LAN.gateway);
  if(LAN.ip){ add(hostAt(LAN.ip,1)); add(hostAt(LAN.ip,254)); }
  const net=subnetOf(LAN.ip||LAN.gateway||typed);
  KNOWN_CAM_IPS.forEach(ip=>{
    if(!net || subnetOf(ip)===net) add(ip);
  });
  // If we have no LAN info, still try the well-known camera addresses
  if(!LAN.ip && !LAN.gateway) KNOWN_CAM_IPS.forEach(add);
  return out;
}

function familiesToScan(){
  const v=$('preset').value;
  if(v==='auto' || v==='custom') return ['viidure','hisnet','novatek','jieli','ddpai','generic'];
  return [v, 'generic'];
}

function filterHttpProbes(fams){
  return HTTP_PROBES.filter(p=>fams.includes(p.family) || p.family==='generic');
}

async function runAllProbes(opts={}){
  await refreshLan({bind:true});
  const hosts=discoverHosts();
  const fams=familiesToScan();
  const httpSpecs=filterHttpProbes(fams);
  const jobs=[];
  hosts.forEach(ip=>{
    httpSpecs.forEach(p=>jobs.push({kind:'http', ip, ...p}));
    if(fams.includes('jieli') || fams.includes('generic') || $('preset').value==='auto'){
      jobs.push({kind:'tcp', ip, port:2222, family:'jieli', note:'JieLi CTP'});
    }
    if(opts.rtsp!==false){
      RTSP_PATHS.forEach(path=>jobs.push({kind:'rtsp', ip, path, family:'rtsp'}));
    }
  });
  const rows=await mapPool(jobs, 8, async job=>{
    if(job.kind==='http'){
      const url=httpUrl(job.ip, job.path);
      const row=await httpProbe(url, {method:job.method, timeout:2500});
      row.family=job.family;
      row.ip=job.ip;
      row.note=job.note||'';
      return row;
    }
    if(job.kind==='tcp'){
      const row=await tcpPortProbe(job.ip, job.port, job.family, job.note);
      row.ip=job.ip;
      return row;
    }
    const row=await rtspProbe(job.ip, job.path);
    row.ip=job.ip;
    return row;
  });
  return {hosts, fams, rows};
}

function pickMatch(rows){
  let best=null, bestScore=-1;
  rows.forEach(row=>{
    const fam=classifyRow(row);
    if(!fam) return;
    const score=familyScore(fam,row) + (row.status===200||row.status==='200'?2:0);
    if(score>bestScore){ bestScore=score; best={row, family:fam==='rtsp-port'?'rtsp':fam}; }
  });
  return best;
}

function applyDiscovery(match){
  const ip=match.row.ip;
  let fam=match.family;
  if(fam==='rtsp' || fam==='generic' || fam==='rtsp-port') fam=(PRESETS[fam]&&fam)||'viidure';
  if(!PRESETS[fam]) fam='viidure';
  P={...PRESETS[fam], ip};
  const streamDefault=(PRESETS[fam].stream||'').replace(/\d+\.\d+\.\d+\.\d+/, ip);
  $('ip').value=ip;
  if(!$('stream').value.trim() || /\d+\.\d+\.\d+\.\d+/.test($('stream').value)){
    $('stream').value=streamDefault || ('rtsp://'+ip+':554');
  }
  return P;
}

function formatReport(meta, rows){
  const now=new Date().toLocaleString('en-US',{timeZone:'America/Detroit', weekday:'short', month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', second:'2-digit'});
  const lines=[];
  lines.push('HWƐ Sentinel v2.0.2 camera test');
  lines.push('Time (America/Detroit): '+now);
  lines.push('Phone IP: '+(LAN.ip||'(unknown)'));
  lines.push('Gateway: '+(LAN.gateway||'(unknown)'));
  lines.push('SSID: '+(LAN.ssid||'(unknown)'));
  lines.push('Netmask: '+(LAN.netmask||'')+(LAN.prefix!=null?'  prefix /'+LAN.prefix:''));
  lines.push('Wi-Fi bound: '+(LAN.bound?'yes':'no'));
  if(LAN.error) lines.push('LAN error: '+LAN.error);
  lines.push('Hosts probed: '+(meta.hosts||[]).join(', '));
  lines.push('Families: '+(meta.fams||[]).join(', '));
  lines.push('');
  const hits=rows.filter(r=>r.ok);
  lines.push('HITS: '+hits.length+' of '+rows.length);
  hits.forEach(r=>{
    lines.push('  ✓ ['+ (r.family||'?') +'] '+r.method+' '+r.url+'  '+r.status+'  '+r.ms+'ms  '+(r.body||''));
  });
  lines.push('');
  lines.push('ALL PROBES');
  rows.forEach(r=>{
    const mark=r.ok?'✓':'✗';
    const st=r.status||0;
    const err=r.error?('  ERR '+r.error):'';
    const body=r.body?('  '+r.body):'';
    lines.push(mark+' ['+(r.family||'?')+'] '+r.method+' '+r.url);
    lines.push('    '+st+'  '+r.ms+'ms'+err+body);
  });
  const pick=pickMatch(rows);
  lines.push('');
  if(pick){
    lines.push('BEST GUESS: '+pick.family+' at '+pick.row.ip);
    lines.push('Evidence: '+pick.row.method+' '+pick.row.url+' → '+pick.row.status+' '+(pick.row.body||'').slice(0,160));
  }else{
    lines.push('BEST GUESS: none — no camera-like response. Stay on the dashcam Wi-Fi, choose Stay connected, then run the test again.');
  }
  return lines.join('\n');
}

function showDiag(text){
  LAST_TEST=text;
  const el=$('diagOut');
  if(el) el.textContent=text;
}

async function probe(){
  clog('Scanning this Wi-Fi for a dashcam…');
  const {hosts, fams, rows}=await runAllProbes({rtsp:true});
  const report=formatReport({hosts,fams}, rows);
  showDiag(report);
  const match=pickMatch(rows);
  if(!match) throw new Error('no answer');
  applyDiscovery(match);
  // If this match was RTSP-only, still try to set a precise stream URL
  if(/^rtsp:/i.test(match.row.url) && match.row.ok){
    $('stream').value=match.row.url;
  }else{
    const rtspHit=rows.find(r=>r.ok && r.ip===match.row.ip && /^rtsp:/i.test(r.url) && /RTSP\/1.0\s+200/i.test(r.body||''));
    if(rtspHit) $('stream').value=rtspHit.url;
  }
  const infoRow=rows.find(r=>r.ok && r.ip===match.row.ip && r.body && classifyRow(r));
  clog('✓ '+match.family+' at '+match.row.ip+'  '+match.row.url+' → '+(match.row.body||match.row.status),'ok');
  return {ok:true, info:(infoRow&&infoRow.body)||'', ip:match.row.ip, base:'http://'+match.row.ip, family:match.family, report};
}

async function runCameraTest(){
  $('bTest').disabled=true;
  showDiag('Running camera test… binding to Wi-Fi and probing known APIs. This takes about 10–20 seconds.');
  clog('Camera test started');
  try{
    const {hosts, fams, rows}=await runAllProbes({rtsp:true});
    const report=formatReport({hosts,fams}, rows);
    showDiag(report);
    const match=pickMatch(rows);
    if(match){
      clog('Test hit: '+match.family+' at '+match.row.ip,'ok');
      toast('Camera answered at '+match.row.ip+' ('+match.family+')');
    }else{
      clog('Camera test finished — no camera-like response','bad');
      toast('No camera API answered. Copy the report if you want to send it.');
    }
  }catch(e){
    const msg='Camera test failed: '+(e.message||e);
    showDiag(msg);
    clog(msg,'bad');
  }finally{
    $('bTest').disabled=false;
  }
}

async function copyTestReport(){
  const text=LAST_TEST||($('diagOut')&&$('diagOut').textContent)||'';
  if(!text || /Not run yet/i.test(text)){ toast('Run the camera test first'); return; }
  try{
    if(navigator.clipboard && navigator.clipboard.writeText){
      await navigator.clipboard.writeText(text);
      toast('Report copied');
      clog('Camera test report copied','ok');
      return;
    }
  }catch(e){}
  try{
    if(CAP.Share && CAP.Share.share){
      await CAP.Share.share({title:'Hwɛ Sentinel camera test', text, dialogTitle:'Share camera test report'});
      clog('Share sheet opened for the report','ok');
      return;
    }
  }catch(e){ clog('Share: '+(e.message||e),'bad'); }
  toast('Could not copy — long-press the report and copy it');
}

function parseStorage(text){
  if(!text) return null;
  const raw=String(text);
  let json=null;
  try{json=JSON.parse(raw)}catch(e){}
  const nums={};
  const grab=(obj, path='')=>{
    if(!obj||typeof obj!=='object') return;
    for(const [k,v] of Object.entries(obj)){
      const key=(path+'.'+k).toLowerCase();
      if(typeof v==='number') nums[key]=v;
      else if(typeof v==='string' && /^\d+(\.\d+)?$/.test(v)) nums[key]=+v;
      else if(v&&typeof v==='object') grab(v, key);
    }
  };
  if(json) grab(json);
  const find=(re)=>{
    for(const [k,v] of Object.entries(nums)){ if(re.test(k)) return {k,v}; }
    return null;
  };
  // free / total in various units
  let free=find(/free|remain|avail|left/);
  let total=find(/total|capacity|size|disk|sd(?!s)/);
  // XML / query-string style
  const xmlFree=raw.match(/<(free|remain|freesize|freespace)[^>]*>([\d.]+)/i) || raw.match(/(free|remain|freesize)=(["']?)([\d.]+)/i);
  const xmlTot=raw.match(/<(total|capacity|sdsize|disksize)[^>]*>([\d.]+)/i) || raw.match(/(total|capacity|sdsize)=(["']?)([\d.]+)/i);
  const toGB=v=>{
    if(v==null) return null;
    if(v>1e12) return v/1e12;      // bytes huge
    if(v>1e9) return v/1e9;         // bytes
    if(v>1e6) return v/1e6;         // KB-ish or already MB? if >1e6 maybe KB
    if(v>4096) return v/1024;       // MB
    return v;                       // already GB
  };
  let freeGB=free?toGB(free.v):null, totGB=total?toGB(total.v):null;
  if(xmlFree) freeGB=toGB(+xmlFree[xmlFree.length-1]);
  if(xmlTot) totGB=toGB(+xmlTot[xmlTot.length-1]);
  if(freeGB==null && totGB==null) return null;
  return {freeGB, totGB, raw:raw.slice(0,200)};
}

function renderStorage(){
  const el=$('sdTxt'), bar=$('sdBar'), note=$('sdNote'), warn=$('sdWarn');
  if(!S.connected){
    el.textContent='Unknown until linked';
    bar.style.width='0';
    note.textContent='Storage is read from the camera when it answers. It is never guessed.';
    warn.classList.add('hidden');
    return;
  }
  if(!S.sd){
    el.textContent='Unknown';
    bar.style.width='0';
    note.textContent='The camera answered, but no storage fields were found in its status.';
    warn.classList.add('hidden');
    return;
  }
  const {freeGB, totGB}=S.sd;
  if(totGB && freeGB!=null){
    const used=Math.max(0, totGB-freeGB);
    const pct=Math.max(0, Math.min(100, used/totGB*100));
    el.textContent=`${used.toFixed(1)} / ${totGB.toFixed(0)} GB`;
    bar.style.width=pct+'%';
    note.textContent=`${Math.round(pct)}% used · loop recording will overwrite unlocked clips first.`;
    // rough overwrite estimate: if we have no bitrate, skip hours unless free is small
    if(freeGB<8){
      const hours=Math.max(0.5, freeGB/2); // ~2 GB/h guess, labeled as estimate
      warn.classList.remove('hidden');
      warn.innerHTML=`<div><strong>Unlocked footage may be overwritten in about ${hours.toFixed(1)} hours</strong> (rough estimate from free space). Lock important clips now.</div>`;
    }else warn.classList.add('hidden');
  }else if(freeGB!=null){
    el.textContent=`${freeGB.toFixed(1)} GB free`;
    bar.style.width='0';
  }else{
    el.textContent='Unknown';
  }
}

async function connect(){
  const ip0=$('ip').value.trim();
  try{
    const res=await probe();
    S.base=res.base; S.connected=true;
    $('dot').classList.add('on');
    $('stat').textContent='Linked · '+res.ip;
    $('healthTitle').textContent='GD340 is linked';
    $('brandSub').textContent='Linked · '+res.ip;
    clog('Camera answered','ok'); toast('Dashcam linked');
    saveSettings();
    await refreshHealth(res.info);
    await loadClips();
    attachLive();
  }catch(err){
    S.connected=false;
    $('dot').classList.remove('on');
    $('stat').textContent='Demo mode';
    clog(NATIVE?'No answer from '+ip0+'. Join the camera Wi-Fi, stay connected, then try again.':'No answer from the camera. Demo mode stays on.','bad');
    toast('Still in demo mode');
  }
}
function useDemo(){
  S.connected=false; S.base=''; S.sd=null;
  $('feed').src=DEMO_IMGS[S.cam]||DEMO_IMGS.front;
  $('feed').style.display='block';
  $('dot').classList.remove('on');
  $('stat').textContent='Demo mode';
  $('healthTitle').textContent='Demo mode';
  $('brandSub').textContent='4-channel AI co-pilot';
  renderStorage();
  renderDemoClips();
  clog('Switched to demo mode');
  toast('Demo mode — no camera needed');
  runAI();
}

function attachLive(){
  const st=$('stream').value.trim();
  if(/^https?:/i.test(st) && !/:554(\/|$)/.test(st)){
    $('feed').src=st;
    $('feed').style.display='block';
    $('feed').onerror=()=>{clog('HTTP live view failed — will use snapshots','bad'); startSnapLoop()};
    $('quadNote').textContent='HTTP live view';
  }else{
    // RTSP cannot play in the WebView <img>/<video>
    $('quadNote').textContent='RTSP — snapshots in-app, VLC for full video';
    startSnapLoop();
    clog('RTSP detected. In-app view uses snapshots; use VLC for the full stream.');
  }
}
let snapTimer=null;
function startSnapLoop(){
  clearInterval(snapTimer);
  if(!S.connected) return;
  const tick=async()=>{
    try{
      const url=S.base+P.snap;
      const b=await camBlob(url);
      const u=URL.createObjectURL(b);
      const old=$('feed').dataset.blob;
      $('feed').src=u; $('feed').dataset.blob=u;
      if(old) URL.revokeObjectURL(old);
    }catch(e){}
  };
  tick();
  snapTimer=setInterval(tick, 1200);
}

async function refreshHealth(infoText){
  let media='';
  try{media=await cam(P.media||P.attr)}catch(e){}
  let attr='';
  try{attr=await cam(P.attr||P.info)}catch(e){}
  S.sd = parseStorage(media) || parseStorage(attr) || parseStorage(infoText);
  renderStorage();
  // channel health: we only know what answered
  const ok=S.connected?'ok':'unknown';
  S.health={front:ok, rear:ok, cabin:ok, side:'unknown'};
  renderChanHealth();
  const kv=$('healthKv');
  kv.innerHTML=`
    <dt style="color:var(--dim)">Wi-Fi / IP</dt><dd style="text-align:right;font-family:Plex,monospace;font-size:12px">${esc($('ip').value)}</dd>
    <dt style="color:var(--dim)">Link</dt><dd style="text-align:right;color:#3ee08f">Connected</dd>
    <dt style="color:var(--dim)">Family</dt><dd style="text-align:right;font-family:Plex,monospace;font-size:12px">${esc($('preset').value)}</dd>
    <dt style="color:var(--dim)">Stream</dt><dd style="text-align:right;font-family:Plex,monospace;font-size:11px;word-break:break-all">${esc($('stream').value)}</dd>`;
}

function renderChanHealth(){
  const map=S.health;
  const label=s=>s==='ok'?'OK':s==='weak'?'Weak':s==='down'?'Down':'Unknown';
  const dot=s=>s==='ok'?'dotg':s==='weak'?'dota':s==='down'?'dotr':'dotu';
  $('chanHealth').innerHTML=CHANS.map(c=>`<div class="chp"><i class="${dot(map[c])}"></i><b>${c[0].toUpperCase()+c.slice(1)}</b><span class="note">${label(map[c])}</span></div>`).join('');
  const set=(id,s)=>{const el=$(id); if(!el)return; el.className=dot(s)};
  set('hFront',map.front); set('hRear',map.rear); set('hCabin',map.cabin); set('hSide',map.side);
  $('qHealth').innerHTML=`<span>Front ${label(map.front)} · Rear ${label(map.rear)}</span><span>Cabin ${label(map.cabin)} · Side ${label(map.side)}</span>`;
}

/* ---------- vault ---------- */
function renderDemoClips(){
  S.clips=CHANS.map((c,i)=>({type:i===0?'loop':i===1?'event':'photo', name:c.toUpperCase()+' demo still', src:DEMO_IMGS[c], demo:true, chan:c}));
  renderClips();
  $('vaultNote').textContent='Sample stills shown in demo mode. Connect the camera to load real files you can play or save.';
}
function renderClips(){
  const list=S.clips.filter(c=>S.filter==='all'||c.type===S.filter);
  $('clips').innerHTML=list.length?list.map((c,i)=>`<button class="vclip" data-i="${S.clips.indexOf(c)}">${c.src?`<img src="${esc(c.src)}" alt="">`:''}<span>${esc((c.type||'').toUpperCase())} · ${esc(c.name||'')}</span></button>`).join(''):'<p class="note">Nothing here yet.</p>';
}
async function loadClips(){
  if(!S.connected){renderDemoClips(); return}
  try{
    const txt=await cam(P.list); let names=[];
    try{
      const j=JSON.parse(txt);
      const walk=o=>{
        if(Array.isArray(o)) o.forEach(walk);
        else if(o&&typeof o==='object'){
          const n=o.name||o.filename||o.NAME||o.file;
          if(n) names.push({name:String(n), path:String(o.path||o.url||o.filepath||n)});
          Object.values(o).forEach(v=>typeof v==='object'&&v&&walk(v));
        }
      };
      walk(j);
    }catch(e){
      const ms=txt.match(/[\w\/.\-]+\.(mp4|mov|ts|jpg|jpeg|avi)/gi)||[];
      names=ms.map(n=>({name:n.split('/').pop(), path:n}));
    }
    if(names.length){
      S.clips=names.map(n=>{
        const path=n.path.startsWith('http')?n.path:(S.base+(n.path.startsWith('/')?n.path:'/'+n.path));
        return {
          type:/\.jpe?g$/i.test(n.name)?'photo':/event|emr|lock|sos/i.test(n.name)?'event':'loop',
          name:n.name.split('/').pop(), path, src:'', demo:false
        };
      });
      $('vaultNote').textContent=S.clips.length+' files on your dashcam — tap one to open.';
      renderClips();
      clog('Loaded '+S.clips.length+' files','ok');
    }else{
      $('vaultNote').textContent='The camera file list was empty or could not be parsed.';
    }
  }catch(e){clog('Could not read file list','bad'); $('vaultNote').textContent='Could not read the camera file list.'}
}

async function openClip(c){
  const player=$('player'), vid=$('playerVid'), img=$('playerImg');
  player.classList.add('show');
  vid.classList.add('hidden'); img.classList.add('hidden');
  if(c.demo || (c.src && !c.path)){
    if(/\.(mp4|mov|ts|avi)$/i.test(c.name)){ vid.src=c.src; vid.classList.remove('hidden'); }
    else { img.src=c.src; img.classList.remove('hidden'); }
    return;
  }
  toast('Loading from camera…');
  try{
    const b=await camBlob(c.path);
    const u=URL.createObjectURL(b);
    if(/^image\//.test(b.type) || /\.jpe?g$/i.test(c.name)){ img.src=u; img.classList.remove('hidden'); }
    else { vid.src=u; vid.classList.remove('hidden'); vid.play().catch(()=>{}); }
  }catch(e){
    toast('Could not fetch that file');
    clog('File fetch failed: '+(e.message||e),'bad');
  }
}

/* ---------- live actions ---------- */
async function send(path, label){
  if(!S.connected){ toast(label+' (demo)'); return false; }
  try{ await cam(path); toast(label+' — sent to camera'); return true; }
  catch(e){ toast(label+' failed: camera not responding'); return false; }
}
function doRec(on){
  S.rec=on;
  $('bRec').innerHTML=on?'Pause<br><small>Recording</small>':'Resume<br><small>Recording</small>';
  send(P.rec(on?1:0), on?'Recording':'Recording paused');
}
function doSnap(){
  const src=$('feed').src;
  S.clips.unshift({type:'photo', name:new Date().toISOString().slice(0,19).replace('T',' '), src, thumb:src, demo:!S.connected});
  renderClips();
  mapEvent('Photo','photo');
  send(P.snap,'Photo captured');
  toast('Photo captured');
}
function doLock(){
  const src=$('feed').src;
  S.clips.unshift({type:'event', name:new Date().toISOString().slice(0,19).replace('T',' '), src, thumb:src, demo:!S.connected, locked:true});
  renderClips();
  mapEvent('Locked clip','event');
  send(P.lock,'Clip locked and protected');
  toast('Clip locked');
}
async function doCam(name){
  const order=CHANS;
  if(!name) name=order[(order.indexOf(S.cam)+1)%order.length];
  S.cam=name;
  $('camLbl').textContent=name[0].toUpperCase()+name.slice(1);
  if(!S.connected){ $('feed').src=DEMO_IMGS[name]||DEMO_IMGS.front; runAI(); }
  else{
    const idx=order.indexOf(name);
    const tries=[P.cam(idx), P.cam(name), '/app/setparamvalue?param=camera&value='+name];
    let ok=false;
    for(const t of tries){
      try{await cam(t); ok=true; clog('Camera switch '+t,'ok'); break}catch(e){}
    }
    if(!ok) clog('No camera-switch command answered — showing local view','bad');
    startSnapLoop();
  }
  toast(name.toUpperCase()+' camera');
  // quad hero
  focusQuad(name);
}

function focusQuad(name){
  const hero=$('qFront');
  const src = S.connected && $('feed').src ? $('feed').src : (DEMO_IMGS[name]||DEMO_IMGS.front);
  if(name==='front' || !DEMO_IMGS[name]) hero.src = S.connected?$('feed').src:DEMO_IMGS.front;
  else hero.src = DEMO_IMGS[name];
  if(!S.connected) hero.src=DEMO_IMGS[name];
}

/* ---------- AI vision ---------- */
async function loadModel(){
  if(!window.cocoSsd){ $('objs').textContent='AI library missing'; return; }
  try{
    $('aiChip').textContent='AI LOADING';
    S.model=await cocoSsd.load({modelUrl:'models/coco-ssd/model.json'});
    S.aiReady=true;
    $('aiChip').textContent='AI VISION · ON';
    $('objs').textContent='AI ready';
    runAI();
  }catch(e){
    console.warn(e);
    $('aiChip').textContent='AI OFFLINE';
    $('objs').textContent='On-device model failed to load';
  }
}

function estimateMeters(det, W, H){
  const h=det.bbox[3];
  const frac=h/H;
  // Rough pinhole: a 1.5 m object filling the frame is a few metres away.
  const real=det.class==='person'?1.7:1.5;
  const meters=Math.max(2, Math.min(80, (real*2.4)/Math.max(0.04,frac)));
  return meters;
}

let aiBusy=false, lastDets=[];
async function runAI(){
  if(!S.aiReady || !S.model || aiBusy || !S.onDeviceAI) return;
  const img=$('feed'), cv=$('ov');
  if(!img.complete || !img.naturalWidth){ setTimeout(runAI, 400); return; }
  aiBusy=true;
  try{
    const rect=cv.getBoundingClientRect();
    const w=Math.max(1, Math.round(rect.width)), h=Math.max(1, Math.round(rect.height));
    const dpr=Math.min(2, devicePixelRatio||1);
    if(cv.width!==w*dpr || cv.height!==h*dpr){ cv.width=w*dpr; cv.height=h*dpr; }
    if(!runAI.off) runAI.off=document.createElement('canvas');
    const off=runAI.off; off.width=w; off.height=h;
    const octx=off.getContext('2d');
    const iw=img.naturalWidth, ih=img.naturalHeight;
    const scale=Math.max(w/iw, h/ih);
    const dw=iw*scale, dh=ih*scale, ox=(w-dw)/2, oy=(h-dh)/2;
    octx.drawImage(img, ox, oy, dw, dh);
    const dets=await S.model.detect(off, 10, 0.45);
    lastDets=dets;
    const ctx=cv.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    let near=0, person=false, labels=0;
    const road=dets.filter(d=>['car','truck','bus','motorcycle','bicycle','person'].includes(d.class));
    road.forEach(d=>{
      const [X,Y,WW,HH]=d.bbox;
      const meters=estimateMeters(d, w, h);
      const cx=X+WW/2, cy=Y+HH;
      const ahead=cx>w*0.25 && cx<w*0.75 && cy>h*0.35;
      if(d.class==='person') person=true;
      if(ahead) near=Math.max(near, 1/(meters/20));
      const danger=(d.class==='person') || (ahead && meters<12);
      const bx=Math.max(0,X), by=Math.max(0,Y);
      const bw=Math.min(WW, w-bx-1), bh=Math.min(HH, h-by-1);
      ctx.strokeStyle=danger?'#ff4d5e':(ahead?'#ffd760':'#2ee6ff');
      ctx.lineWidth=2;
      if(bw>2 && bh>2) ctx.strokeRect(bx,by,bw,bh);
      const short=w<380 || bx+bw>w*0.62;
      const text=short
        ? (d.class==='person'?'PERSON':'CAR')+' '+Math.round(meters)+'m'
        : (d.class==='person'?'PERSON':'CAR')+'  '+Math.round(d.score*100)+'%  ·  '+Math.round(meters)+' m';
      ctx.font='11px IBM Plex Mono, Plex, monospace';
      const tw=ctx.measureText(text).width+10;
      const inset=6;
      const tx=Math.max(inset, Math.min(bx, w-tw-inset));
      let ty=by>16+inset?by-2:Math.min(by+bh+14, h-2);
      if(ty-14<inset) ty=14+inset;
      if(ty>h-inset) ty=h-inset;
      ctx.fillStyle=danger?'#ff4d5e':(ahead?'#ffd760':'#2ee6ff');
      ctx.fillRect(tx, ty-14, Math.min(tw, w-tx), 15);
      ctx.fillStyle=ahead&&!danger?'#1a1404':'#041418';
      if(danger) ctx.fillStyle='#fff';
      if(ahead&&!danger) ctx.fillStyle='#1a1404';
      if(!danger && !ahead) ctx.fillStyle='#041418';
      ctx.fillText(text, tx+5, ty-3);
      if(ahead && d.class!=='person'){
        const gap=fmtGap(meters, S.speed);
        const gw=ctx.measureText(gap).width+10;
        const gx=Math.max(6, Math.min(bx+bw/2-gw/2, w-gw-6));
        const gy=Math.min(by+bh+4, h-18);
        ctx.fillStyle='#041418ee';
        ctx.strokeStyle='#2ee6ff';
        ctx.fillRect(gx, gy, gw, 16);
        ctx.strokeRect(gx, gy, gw, 16);
        ctx.fillStyle='#2ee6ff';
        ctx.fillText(gap, gx+5, gy+12);
      }
      labels++;
    });
    const risk=Math.min(100, Math.round(near*near*70 + (person?35:0) + (S.speed>55?10:0)));
    setRisk(risk, person);
    $('objs').innerHTML=labels? (labels+' object'+(labels>1?'s':'')+' tracked'+(person?'<br><span style="color:#ff8a96">Person in view</span>':'')) : 'No objects in view';
  }catch(e){ /* keep last frame */ }
  finally{ aiBusy=false; }
}

function setRisk(risk, person){
  const arc=$('riskArc'), t=$('riskT'), alert=$('alert'), at=$('alertTxt');
  const label=risk>60?'HIGH':risk>30?'MED':'LOW';
  const color=risk>60?'#ff4d5e':risk>30?'#ffd760':'#3ee08f';
  arc.setAttribute('stroke', color);
  arc.setAttribute('stroke-dashoffset', String(138-138*risk/100));
  t.textContent=label; t.setAttribute('fill', color);
  if(risk>60 || person){
    alert.classList.remove('hidden');
    at.innerHTML=person
      ? `<b>Person in view</b> — give space. Say “Hwɛ, sie clip no” to lock a clip.`
      : `<b>Close following</b> — leave a longer gap.`;
    if(risk>60 && !setRisk.warned){ setRisk.warned=1; if(S.score==null)S.score=85; S.score=Math.max(40,(S.score||85)-2); }
  }else{
    alert.classList.add('hidden'); setRisk.warned=0;
  }
}

/* ---------- map + trips ---------- */
const M={map:null, trail:[], line:null, me:null, follow:true, events:[], tiles:0, crashMap:null};
function mapInit(){
  if(M.map || !window.L) return;
  M.map=L.map('map',{zoomControl:false, attributionControl:false}).setView([S.lat,S.lng], 14);
  const Cached=L.TileLayer.extend({
    createTile(c, done){
      const img=document.createElement('img'), k=c.z+'/'+c.x+'/'+c.y, url=this.getTileUrl(c);
      img.alt='';
      const net=()=>{img.crossOrigin='anonymous'; img.onload=()=>{done(null,img); saveTile(k,img)}; img.onerror=e=>done(e,img); img.src=url};
      DB.get('tiles',k).then(r=>{
        if(!r) return net();
        img.onload=()=>{URL.revokeObjectURL(img.src); done(null,img)};
        img.onerror=net; img.src=URL.createObjectURL(r.b);
      }).catch(net);
      return img;
    }
  });
  new Cached('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(M.map);
  M.line=L.polyline(M.trail,{color:'#2ee6ff',weight:5,opacity:.9}).addTo(M.map);
  M.me=L.circleMarker([S.lat,S.lng],{radius:9,color:'#fff',weight:3,fillColor:'#d4af37',fillOpacity:1}).addTo(M.map);
  M.map.on('dragstart',()=>{M.follow=false});
}
function saveTile(k,img){
  try{
    const c=document.createElement('canvas'); c.width=c.height=256; c.getContext('2d').drawImage(img,0,0,256,256);
    c.toBlob(b=>{ if(b) DB.put('tiles',{b,t:Date.now()},k).then(()=>{M.tiles++; showOff()}).catch(()=>{}); }, 'image/png');
  }catch(e){}
}
function showOff(){ $('offStat').textContent=M.tiles?M.tiles+' map tiles saved on this phone.':'No map saved yet. Open this screen with mobile data to cache your usual roads.'; }
function mapEvent(label, kind){
  const e={lat:S.lat,lng:S.lng,label,time:nowTxt(),c:kind==='photo'?'#d4af37':'#ff4d5e'};
  M.events.unshift(e);
  if(M.map) L.circleMarker([e.lat,e.lng],{radius:7,color:'#fff',weight:2,fillColor:e.c,fillOpacity:1}).addTo(M.map).bindPopup(esc(e.label)+'<br>'+esc(e.time));
}
function mapTick(){
  S.maxSpd=Math.max(S.maxSpd||0, S.speed);
  if(S.speed>0||!M.trail.length){ M.trail.push([S.lat,S.lng]); if(M.trail.length>5000) M.trail.shift(); }
  if(M.map){ M.line.setLatLngs(M.trail); M.me.setLatLng([S.lat,S.lng]); if(M.follow && $('v-insights').classList.contains('act')) M.map.panTo([S.lat,S.lng],{animate:false}); }
}
async function saveTrip(){
  if(M.trail.length<3) return;
  const t={id:TRIP.id, end:Date.now(), miles:+S.trip.toFixed(2), max:S.maxSpd||0, demo:!S.gps,
    events:M.events.slice(0,50), trail:M.trail.filter((_,i)=>i%3===0||i===M.trail.length-1), score:S.score};
  try{await DB.put('trips',t); renderTrips(); renderInsights()}catch(e){}
}
async function renderTrips(){
  let list=[]; try{list=(await DB.all('trips')).sort((a,b)=>b.id-a.id)}catch(e){return}
  for(const old of list.slice(100)) DB.del('trips',old.id).catch(()=>{});
  $('tripList').innerHTML=list.length?list.slice(0,20).map(t=>{
    const d=new Date(t.id);
    return `<div class="item"><div class="txt"><b>${esc(d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}))} · ${esc(d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}))}</b>
      <span class="note">${esc(fmtTrip(t.miles||0))} · top ${esc(fmtSpeed(t.max||0).t)} · ${(t.events||[]).length} events${t.demo?' · sample GPS':''}</span></div></div>`;
  }).join(''):'<p class="note">Trips are saved automatically while you drive.</p>';
}
function renderInsights(){
  DB.all('trips').then(list=>{
    const real=list.filter(t=>!t.demo && (t.miles||0)>0.2);
    const ev=real.flatMap(t=>t.events||[]);
    const scores=real.map(t=>t.score).filter(s=>s!=null);
    const avg=scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length):(S.score!=null?Math.round(S.score):null);
    $('scoreN').textContent=avg!=null?avg:'—';
    if(!real.length){
      $('scoreTrend').innerHTML='Scores build from real trips once you start driving with GPS. Demo trails are not counted.';
      $('learn').innerHTML=`<div class="card"><h3>No learned insights yet</h3><p class="note">After a few real trips, Hwɛ will point out hard-brake spots and close-following patterns.</p></div>`;
      return;
    }
    $('scoreTrend').innerHTML=`${real.length} saved trip${real.length>1?'s':''} · ${ev.length} events.`;
    const cards=[];
    const brakes=ev.filter(e=>/impact|brake|lock/i.test(e.label||''));
    if(brakes.length) cards.push(`<div class="card"><h3>Impacts and locks</h3><p class="note">${brakes.length} were saved across your trips. Open the evidence pack to share one.</p></div>`);
    cards.push(`<div class="card"><h3>Keep a 3-second gap</h3><p class="note">Following-distance alerts come from the on-device model on this phone, not the cloud.</p></div>`);
    $('learn').innerHTML=cards.join('');
  }).catch(()=>{});
}

/* ---------- crash pack ---------- */
function crc32(buf){
  let c=0xffffffff;
  const tbl=crc32.t||(crc32.t=new Uint32Array(256).map((_,n)=>{let v=n;for(let k=0;k<8;k++)v=v&1?0xedb88320^(v>>>1):v>>>1;return v>>>0}));
  for(let i=0;i<buf.length;i++) c=tbl[(c^buf[i])&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
function zipStore(files){
  // files: [{name, data:Uint8Array}]
  const parts=[], central=[], recs=[];
  let offset=0;
  const enc=new TextEncoder();
  for(const f of files){
    const name=enc.encode(f.name), data=f.data, crc=crc32(data);
    const local=new ArrayBuffer(30+name.length);
    const v=new DataView(local);
    v.setUint32(0,0x04034b50,true); v.setUint16(4,20,true);
    v.setUint16(16,0,true); // stored
    v.setUint32(14,crc,true); v.setUint32(18,data.length,true); v.setUint32(22,data.length,true);
    v.setUint16(26,name.length,true);
    const loc=new Uint8Array(30+name.length); loc.set(new Uint8Array(local)); loc.set(name,30);
    // fix: DataView on loc directly
    const dv=new DataView(loc.buffer);
    dv.setUint32(0,0x04034b50,true);
    dv.setUint16(4,20,true);
    dv.setUint32(14,crc,true);
    dv.setUint32(18,data.length,true);
    dv.setUint32(22,data.length,true);
    dv.setUint16(26,name.length,true);
    parts.push(loc, data);
    const cen=new Uint8Array(46+name.length);
    const dc=new DataView(cen.buffer);
    dc.setUint32(0,0x02014b50,true);
    dc.setUint16(4,20,true); dc.setUint16(6,20,true);
    dc.setUint32(16,crc,true);
    dc.setUint32(20,data.length,true); dc.setUint32(24,data.length,true);
    dc.setUint16(28,name.length,true);
    dc.setUint32(42,offset,true);
    cen.set(name,46);
    recs.push(cen);
    offset += loc.length+data.length;
  }
  const centralSize=recs.reduce((a,b)=>a+b.length,0);
  const end=new Uint8Array(22);
  const de=new DataView(end.buffer);
  de.setUint32(0,0x06054b50,true);
  de.setUint16(8,files.length,true); de.setUint16(10,files.length,true);
  de.setUint32(12,centralSize,true); de.setUint32(16,offset,true);
  const total=offset+centralSize+22;
  const out=new Uint8Array(total);
  let p=0; for(const x of parts){out.set(x,p);p+=x.length}
  for(const x of recs){out.set(x,p);p+=x.length}
  out.set(end,p);
  return out;
}

async function buildPack(reason){
  const id=Date.now();
  const pack={
    id, reason:reason||'impact',
    peakG:+(S.maxG||S.g||0).toFixed(2),
    speedMph:S.speed, units:S.units,
    when:new Date(id).toISOString(),
    whenLocal:dateTxt(new Date(id))+' · '+nowTxt(new Date(id)),
    zone:'America/Detroit',
    lat:S.lat, lng:S.lng, heading:S.hdg,
    trail:M.trail.slice(-300),
    events:M.events.slice(0,20),
    connected:S.connected,
    note:'Stored on this phone. Not uploaded to any cloud.'
  };
  S.peakPack=pack;
  renderPack(pack);
  try{await DB.put('packs', pack)}catch(e){}
  return pack;
}

function renderPack(pack){
  if(!pack){
    $('peakG').textContent='—';
    $('crashDate').textContent='No impact yet';
    $('crashTime').textContent='A pack will appear after a lock or impact';
    $('crashMeta').innerHTML='';
    $('crashThumbs').innerHTML=CHANS.map(c=>`<div class="th"><img src="${DEMO_IMGS[c]}" alt="${c}"><span>${c.toUpperCase()}</span></div>`).join('');
    return;
  }
  $('peakG').textContent=pack.peakG.toFixed(2)+' g';
  $('crashDate').textContent=pack.whenLocal.split(' · ')[0];
  $('crashTime').textContent=(pack.whenLocal.split(' · ')[1]||'');
  $('crashMeta').innerHTML=`
    <div><b style="display:block;font-family:Plex,monospace;font-size:10px;color:var(--dim);letter-spacing:.08em;text-transform:uppercase">Place</b>${pack.lat.toFixed(4)}, ${pack.lng.toFixed(4)}</div>
    <div><b style="display:block;font-family:Plex,monospace;font-size:10px;color:var(--dim);letter-spacing:.08em;text-transform:uppercase">Speed</b>${esc(fmtSpeed(pack.speedMph||0).t)}</div>
    <div><b style="display:block;font-family:Plex,monospace;font-size:10px;color:var(--dim);letter-spacing:.08em;text-transform:uppercase">Heading</b>${pack.heading!=null?pack.heading+'°':'—'}</div>
    <div><b style="display:block;font-family:Plex,monospace;font-size:10px;color:var(--dim);letter-spacing:.08em;text-transform:uppercase">Reason</b>${esc(pack.reason)}</div>`;
  $('crashThumbs').innerHTML=CHANS.map(c=>`<div class="th"><img src="${DEMO_IMGS[c]}" alt="${c}"><span>${c.toUpperCase()}</span></div>`).join('');
}
function initCrashMap(pack){
  if(!window.L || !$('crashMap') || !pack) return;
  if(!$('v-crash').classList.contains('act')) return;
  try{
    if(!M.crashMap){
      M.crashMap=L.map('crashMap',{zoomControl:false,attributionControl:false}).setView([pack.lat,pack.lng],13);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(M.crashMap);
      M.crashPin=L.circleMarker([pack.lat,pack.lng],{radius:9,color:'#fff',weight:2,fillColor:'#ff4d5e',fillOpacity:1}).addTo(M.crashMap);
    }else{
      M.crashMap.setView([pack.lat,pack.lng],13);
      if(M.crashPin) M.crashPin.setLatLng([pack.lat,pack.lng]);
    }
    setTimeout(()=>{ try{ M.crashMap.invalidateSize(); M.crashMap.setView([pack.lat,pack.lng],13);}catch(e){} }, 80);
  }catch(e){}
}

function packHTML(pack){
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>HWƐ Sentinel evidence pack</title>
  <style>body{font:16px/1.5 system-ui;background:#0b0e16;color:#e9edf5;padding:24px}h1{color:#d4af37}pre{white-space:pre-wrap}</style></head>
  <body><h1>HWƐ SENTINEL</h1><p>Evidence pack · Medase Unitelle LLC</p>
  <p><b>${esc(pack.whenLocal)}</b> (America/Detroit)</p>
  <p>Peak force ${pack.peakG} g · ${esc(fmtSpeed(pack.speedMph||0).t)}</p>
  <p>Location ${pack.lat.toFixed(5)}, ${pack.lng.toFixed(5)}</p>
  <p>This file was stored on the phone. It was not uploaded to a cloud service.</p>
  <pre>${esc(JSON.stringify(pack,null,2))}</pre></body></html>`;
}

async function savePackToPhone(){
  const pack=S.peakPack||await buildPack('manual');
  const enc=new TextEncoder();
  const json=enc.encode(JSON.stringify(pack,null,2));
  const html=enc.encode(packHTML(pack));
  const zip=zipStore([
    {name:'evidence.json', data:json},
    {name:'evidence.html', data:html}
  ]);
  const filename='hwe-evidence-'+pack.id+'.zip';
  if(CAP.Filesystem){
    try{
      const b64=btoa(String.fromCharCode(...zip.subarray(0, Math.min(zip.length, 50000))) ); // may fail if large
    }catch(e){}
    try{
      let binary='', chunk=0x8000;
      for(let i=0;i<zip.length;i+=chunk){ binary+=String.fromCharCode.apply(null, zip.subarray(i,i+chunk)); }
      const b64=btoa(binary);
      const res=await CAP.Filesystem.writeFile({
        path:'HWƐ-Sentinel/'+filename,
        data:b64, directory:'DOCUMENTS', recursive:true
      });
      toast('Saved on this phone');
      $('packNote').textContent='Saved as '+filename+' in Documents.';
      return res.uri||res.path;
    }catch(e){ clog('Filesystem write failed: '+(e.message||e),'bad'); }
  }
  // browser fallback
  const blob=new Blob([zip],{type:'application/zip'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; a.click();
  toast('Evidence pack downloaded');
  return filename;
}
async function sharePack(){
  const pack=S.peakPack||await buildPack('share');
  if(CAP.Share){
    try{
      const uri=await savePackToPhone();
      await CAP.Share.share({
        title:'HWƐ Sentinel evidence pack',
        text:`Impact ${pack.peakG} g · ${pack.whenLocal}\n${pack.lat.toFixed(5)}, ${pack.lng.toFixed(5)}\nStored on this phone.`,
        url: uri && String(uri).startsWith('file')?uri:undefined,
        files: uri?[uri]:undefined
      });
      return;
    }catch(e){ clog('Share: '+(e.message||e),'bad'); }
  }
  await savePackToPhone();
}

/* ---------- voice ---------- */
const CMD = [
  {re:/(fa\s*mfonin)|take (a )?photo|snap|picture/i, fn:()=>{doSnap(); return {twi:'Mfonin no aba. ✓', en:'Photo saved to the vault'}}},
  {re:/(sie\s*clip)|(lock this clip)|lock|sos|save clip/i, fn:()=>{doLock(); return {twi:'Clip no asie. ✓', en:'Locked and protected from loop overwrite'}}},
  {re:/(stop|pause).*(rec)?|pause recording/i, fn:()=>{doRec(false); return {twi:'Yɛagyae.', en:'Recording paused'}}},
  {re:/(start|resume|begin).*rec|start recording/i, fn:()=>{doRec(true); return {twi:'Yɛato record.', en:'Recording resumed'}}},
  {re:/night/i, fn:()=>{S.night=!S.night; return {twi:S.night?'Anadwo no.':'Ade kye.', en:'Night hint '+(S.night?'on':'off')}}},
  {re:/rear/i, fn:()=>{doCam('rear'); return {twi:'Akyi.', en:'Rear camera'}}},
  {re:/cabin|inside/i, fn:()=>{doCam('cabin'); return {twi:'Emu.', en:'Cabin camera'}}},
  {re:/side/i, fn:()=>{doCam('side'); return {twi:'Nkyɛn.', en:'Side camera'}}},
  {re:/front/i, fn:()=>{doCam('front'); return {twi:'Anim.', en:'Front camera'}}},
  {re:/quad|all cameras/i, fn:()=>{go('quad'); return {twi:'Cameras nyinaa.', en:'Quad view'}}},
];
function handleCommand(raw){
  const c=String(raw||'').trim();
  if(!c) return;
  sayUI('me', c);
  // wake word strip
  const body=c.replace(/^\s*(hw[eɛ]|hwe|hwɛ|hey\s*hwe|ok\s*hwe)[,:]?\s*/i,'');
  const hit=CMD.find(x=>x.re.test(body)||x.re.test(c));
  if(hit){
    const r=hit.fn();
    sayUI('ai', r.twi, r.en);
    speak(r.en);
  }else{
    sayUI('ai', 'Mente aseɛ pɛ.', 'Try: fa mfonin, sie clip no, lock this clip, rear camera.');
    speak('Try: take a photo, or lock this clip.');
  }
}
async function speak(text){
  try{
    if(CAP.TextToSpeech){ await CAP.TextToSpeech.speak({text, lang:'en-US', rate:0.95}); return; }
  }catch(e){}
  try{
    if(window.speechSynthesis){
      const u=new SpeechSynthesisUtterance(text); u.lang='en-US'; speechSynthesis.speak(u);
    }
  }catch(e){}
}

let listening=false;
async function toggleListen(){
  if(listening){ stopListen(); return; }
  listening=true;
  $('bListen').textContent='Stop';
  $('listenState').textContent='Listening for “Hwɛ”…';
  $('wakeLbl').textContent='Listening…';
  if(CAP.SpeechRecognition){
    try{
      const perm=await CAP.SpeechRecognition.requestPermissions();
      await CAP.SpeechRecognition.start({language:'en-US', partialResults:true, popup:false, maxResults:5});
      CAP.SpeechRecognition.addListener('partialResults', ev=>{
        const t=(ev.matches&&ev.matches[0])||ev.value||'';
        if(t) onHeard(t);
      });
      CAP.SpeechRecognition.addListener('result', ev=>{ // some versions
        const t=(ev.matches&&ev.matches[0])||'';
        if(t) onHeard(t);
      });
      return;
    }catch(e){ clog('Speech plugin: '+(e.message||e),'bad'); }
  }
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){ toast('Voice listening needs the installed app or a browser with speech recognition'); stopListen(); return; }
  const rec=new SR(); rec.lang='en-US'; rec.continuous=true; rec.interimResults=true;
  rec.onresult=ev=>{
    const last=ev.results[ev.results.length-1];
    const t=last[0].transcript;
    if(last.isFinal||/hw[eɛ]|lock|photo|mfonin|clip/i.test(t)) onHeard(t);
  };
  rec.onerror=()=>stopListen();
  rec.onend=()=>{ if(listening) try{rec.start()}catch(e){} };
  toggleListen.rec=rec; rec.start();
}
function stopListen(){
  listening=false;
  $('bListen').textContent='Listen';
  $('listenState').textContent='Tap Listen, then say “Hwɛ”';
  $('wakeLbl').textContent='Say “Hwɛ”';
  try{ if(CAP.SpeechRecognition) CAP.SpeechRecognition.stop(); }catch(e){}
  try{ toggleListen.rec && toggleListen.rec.stop(); }catch(e){}
}
let lastHeard='';
function onHeard(t){
  const s=t.trim();
  if(!s || s===lastHeard) return;
  // accept command if it contains wake word or is a known phrase
  if(/hw[eɛèé]|hwe\b|fa\s*mfonin|sie\s*clip|lock|photo|snap/i.test(s)){
    lastHeard=s;
    handleCommand(s);
  }
}

/* ---------- sensors ---------- */
function startSensors(){
  try{
    navigator.geolocation.watchPosition(p=>{
      S.gps=true;
      S.lat=p.coords.latitude; S.lng=p.coords.longitude;
      if(p.coords.speed!=null && p.coords.speed>=0) S.speed=Math.round(p.coords.speed*2.237);
      if(p.coords.heading!=null) S.hdg=Math.round(p.coords.heading);
    },()=>{}, {enableHighAccuracy:true, maximumAge:1000});
  }catch(e){}
  addEventListener('devicemotion', e=>{
    const a=e.accelerationIncludingGravity||e.acceleration;
    if(!a||a.x==null) return;
    S.motion=true;
    const g=Math.hypot(a.x||0,a.y||0,a.z||0)/9.81;
    // high-pass-ish: use linear acceleration if present
    const lin=e.acceleration;
    const lg=lin&&lin.x!=null?Math.hypot(lin.x,lin.y,lin.z)/9.81:Math.abs(g-1);
    S.g=lg;
    S.maxG=Math.max(S.maxG,lg);
    if(lg>1.3 && Date.now()-(S.lastHit||0)>15000){
      S.lastHit=Date.now();
      doLock();
      buildPack('impact').then(()=>{ go('crash'); toast('Impact '+lg.toFixed(2)+' g — pack ready'); speak('Impact detected. Clip locked.'); });
    }
  });
}

async function setKeepAwake(on){
  S.keepAwake=on;
  try{
    if(on){
      if(navigator.wakeLock) wakeLock=await navigator.wakeLock.request('screen');
      if(CAP.KeepAlive && CAP.KeepAlive.start) await CAP.KeepAlive.start();
    }else{
      if(wakeLock){await wakeLock.release(); wakeLock=null}
      if(CAP.KeepAlive && CAP.KeepAlive.stop) await CAP.KeepAlive.stop();
    }
  }catch(e){}
}

/* ---------- pairing ---------- */
async function oneTapPair(){
  const ssid=$('ssid').value.trim();
  if(CAP.CamNet && CAP.CamNet.join){
    try{
      toast('Requesting camera Wi-Fi…');
      await CAP.CamNet.join({ssid, ips:[LAN.gateway,'192.168.60.1','192.168.169.1','192.168.1.254'].filter(Boolean)});
      clog('Network bind requested','ok');
      setTimeout(connect, 1500);
      return;
    }catch(e){ clog('Pair plugin: '+(e.message||e),'bad'); }
  }
  toast('Open system Wi-Fi, join the camera, then tap Connect');
  sayPairGuide(ssid);
}
function sayPairGuide(ssid){
  clog('One-tap pairing is limited by Android unless a Wi-Fi name is saved and the system dialog is accepted. Join '+(ssid||'the GD340 network')+' in Settings, choose Stay connected, turn off mobile data if the phone hops away, then tap Connect.');
}

/* ---------- nav / tick ---------- */
function go(name){
  $$('.view').forEach(v=>v.classList.toggle('act', v.id==='v-'+name));
  $$('#nav a').forEach(a=>a.classList.toggle('on', a.dataset.v===name));
  if(name==='insights'){ mapInit(); setTimeout(()=>{if(M.map){M.map.invalidateSize(); M.map.panTo([S.lat,S.lng])}}, 80); renderInsights(); renderTrips(); }
  if(name==='health'){ renderStorage(); renderChanHealth(); refreshLan({bind:true}); }
  if(name==='crash'){ renderPack(S.peakPack); setTimeout(()=>initCrashMap(S.peakPack||{lat:S.lat,lng:S.lng}),80); }
  if(name==='settings'){ syncSettingsUI(); }
  $('main').scrollTop=0;
}
function syncSettingsUI(){
  $$('#units button').forEach(b=>b.classList.toggle('on', b.dataset.u===S.units));
  $('tWake').classList.toggle('on', S.keepAwake);
  $('tAI').classList.toggle('on', S.onDeviceAI);
}
function tickHUD(){
  const t=new Date();
  $('clock').textContent=t.toLocaleTimeString('en-US',{timeZone:'America/Detroit',hour:'numeric',minute:'2-digit',hour12:false}).replace(/^24/,'00');
  // 24h-ish: the option hour12 false is good. America/Detroit.
  if(S.rec) S.recT++;
  S.trip += S.speed/3600;
  const sp=fmtSpeed(S.speed);
  $('spd').textContent=sp.n;
  $('spdU').textContent=S.units==='kph'?'KM/H':'MPH';
  if(S.units==='both') $('spdU').textContent='MPH';
  $('gf').textContent=(S.g||0).toFixed(2)+' g';
  $('trip').textContent=fmtTrip(S.trip);
  const m=String(S.recT/60|0).padStart(2,'0'), s=String(S.recT%60).padStart(2,'0');
  $('recTag').innerHTML=`<i></i>${S.rec?'REC':'PAUSED'} ${m}:${s}`;
  const cam=S.cam.toUpperCase();
  const hdg=S.hdg!=null?String(S.hdg).padStart(3,'0')+'°':'---';
  const mode=S.connected?( /rtsp/i.test($('stream').value)?'RTSP':'LIVE'):'DEMO';
  const line2='HDG '+hdg+(S.gps?' · GPS':'');
  $('hudTr').innerHTML=`<span>${esc(cam)} · ${mode}</span><span>${esc(line2)}</span>`;
  mapTick();
}

/* ---------- wiring ---------- */
function wire(){
  document.documentElement.classList.toggle('native', NATIVE);
  document.body.classList.toggle('native', NATIVE);
  if(NATIVE && CAP.StatusBar){
    const sb=CAP.StatusBar;
    Promise.resolve(sb.setOverlaysWebView && sb.setOverlaysWebView({overlay:false})).catch(()=>{});
    Promise.resolve(sb.setBackgroundColor && sb.setBackgroundColor({color:'#05060a'})).catch(()=>{});
    Promise.resolve(sb.setStyle && sb.setStyle({style:'LIGHT'})).catch(()=>{});
  }
  loadSettings();
  refreshLan({bind:true}).then(()=>saveSettings());
  syncSettingsUI();
  renderDemoClips();
  renderStorage();
  renderChanHealth();
  renderPack(null);
  renderInsights();

  $('nav').addEventListener('click', e=>{
    const a=e.target.closest('a'); if(!a) return;
    e.preventDefault(); go(a.dataset.v);
  });
  $('bSettings').onclick=()=>go('settings');

  $('bConn').onclick=connect;
  $('bDemo').onclick=useDemo;
  $('bPair').onclick=oneTapPair;
  $('bTest').onclick=runCameraTest;
  $('bCopyTest').onclick=copyTestReport;
  $('preset').onchange=e=>{
    const p=PRESETS[e.target.value];
    if(p){P=p;$('ip').value=p.ip;$('stream').value=p.stream}
    saveSettings();
  };
  ['ip','stream','ssid'].forEach(id=>$(id).addEventListener('change',saveSettings));

  $('bRec').onclick=()=>doRec(!S.rec);
  $('bSnap').onclick=doSnap;
  $('bLock').onclick=()=>{doLock(); buildPack('lock').then(()=>{});};
  $('bCam').onclick=()=>doCam();
  $('bWake').onclick=toggleListen;
  $('bListen').onclick=toggleListen;
  $('cmdF').onsubmit=e=>{e.preventDefault(); const c=$('cmd').value; $('cmd').value=''; handleCommand(c)};
  $('sug').onclick=e=>{const b=e.target.closest('button'); if(b) handleCommand(b.dataset.c)};

  $('filters').onclick=e=>{const b=e.target.closest('button'); if(!b)return; S.filter=b.dataset.f; $$('#filters button').forEach(x=>x.classList.toggle('on',x===b)); renderClips()};
  $('clips').onclick=e=>{const b=e.target.closest('[data-i]'); if(b) openClip(S.clips[+b.dataset.i])};
  $('bClosePlayer').onclick=()=>{$('player').classList.remove('show'); $('playerVid').pause()};
  $('bVlc').onclick=()=>{
    const u=$('stream').value.trim();
    if(!u){toast('Set a stream URL first'); return}
    if(NATIVE){ location.href=u; clog('Opening '+u+' in an external player'); }
    else { toast('VLC hand-off works in the installed app'); clog('VLC hand-off needs the Android app'); }
  };

  $$('#v-quad .ch').forEach(ch=>ch.onclick=()=>doCam(ch.dataset.ch));

  $('bFollow').onclick=()=>{M.follow=true; if(M.map) M.map.setView([S.lat,S.lng],16)};
  $('bNewTrip').onclick=async()=>{await saveTrip(); TRIP={id:Date.now()}; S.trip=0; S.maxSpd=0; M.events=[]; M.trail=[[S.lat,S.lng]]; toast('New trip started'); renderTrips()};
  $('bOffClear').onclick=async()=>{try{await DB.clear('tiles'); M.tiles=0; showOff(); toast('Saved map cleared')}catch(e){}};
  $('bShareIns').onclick=sharePack;
  $('bSavePack').onclick=savePackToPhone;

  $$('#units button').forEach(b=>b.onclick=()=>{S.units=b.dataset.u; syncSettingsUI(); saveSettings(); tickHUD(); toast('Units: '+(S.units==='both'?'mph and km/h':S.units))});
  $('tWake').onclick=()=>{setKeepAwake(!S.keepAwake); syncSettingsUI(); saveSettings()};
  $('tAI').onclick=()=>{S.onDeviceAI=!S.onDeviceAI; syncSettingsUI(); saveSettings(); if(S.onDeviceAI) runAI(); else {$('aiChip').textContent='AI PAUSED'; $('ov').getContext('2d').clearRect(0,0,3000,3000)}};

  setInterval(tickHUD, 1000);
  setInterval(()=>{ if(S.onDeviceAI) runAI(); }, 900);
  setInterval(saveTrip, 30000);
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) saveTrip(); else if(S.keepAwake) setKeepAwake(true); });

  startSensors();
  setKeepAwake(S.keepAwake);
  DB.count('tiles').then(n=>{M.tiles=n; showOff()}).catch(()=>{$('offStat').textContent='Offline map storage will work in the installed app.'});
  loadModel();
  tickHUD();
  clog('HWƐ Sentinel v2.0.2 ready. Join your dashcam Wi-Fi, then tap Connect — or stay in demo mode.');
  if(!NATIVE) clog('This is the web preview. GPS, voice, share and the camera link are fullest in the installed app.');

  // seed a single clearly labeled sample trip only if history is empty, so Insights isn't blank
  DB.all('trips').then(list=>{
    if(list.length) {renderTrips(); renderInsights(); return;}
  }).catch(()=>{});
}

if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', wire);
else wire();
window.go=go;
})();
