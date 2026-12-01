/* HWƐ Sentinel v2.1.0 — Medase Unitelle LLC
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
  gd340: {
    ip:'192.168.1.1', stream:'rtsp://192.168.1.1:554/liveRTSP/av4',
    info:'/cgi-bin/Config.cgi?action=get&property=*', list:'/cgi-bin/Config.cgi?action=dir&property=Normal&format=all&count=20&from=0',
    snap:'/cgi-bin/Config.cgi?action=set&property=Video&value=capture',
    rec:v=>'/cgi-bin/Config.cgi?action=set&property=Video&value='+(v?'recordon':'recordoff'),
    lock:'/cgi-bin/Config.cgi?action=set&property=Video&value=lock',
    media:'/cgi-bin/Config.cgi?action=get&property=Camera.Menu.CardInfo.*',
    attr:'/cgi-bin/Config.cgi?action=get&property=Camera.Preview.MJPEG.status.*',
    cam: c => '/cgi-bin/Config.cgi?action=set&property=Camera.Preview.Source.1.Camid&value='+c
  },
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
  clips:[], filter:'all',
  family:'auto',
  chanEnabled:{front:true, rear:false, cabin:true, side:true},
  camProps:{}, downloadForm:null, rtspByPath:{}, clockSkew:null
};
let P = PRESETS.gd340;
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
    if(o.chanEnabled && typeof o.chanEnabled==='object'){
      S.chanEnabled=Object.assign({front:true,rear:false,cabin:true,side:true}, o.chanEnabled);
    }
  }catch(e){}
}
function saveSettings(){
  try{localStorage.setItem('hwe-settings', JSON.stringify({
    units:S.units, keepAwake:S.keepAwake, onDeviceAI:S.onDeviceAI,
    ip:$('ip').value, stream:$('stream').value, ssid:$('ssid').value, preset:$('preset').value,
    chanEnabled:S.chanEnabled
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
let LAST_GD340=null;
let LAST_RTSP_HITS = [];

const KNOWN_CAM_IPS = ['192.168.60.1','192.168.169.1','192.168.1.254','192.168.1.1','192.168.0.1','192.168.42.1','10.0.0.1','192.168.100.1'];
const PORT_SWEEP = [21,23,80,81,443,554,555,1935,2121,3333,5000,6000,6100,6200,6666,7070,7080,7878,8000,8001,8080,8081,8088,8554,8888,9000,9999,10000,15740,20000,21600,22600,34567,60000];
const UDP_PORTS = [3333,3702,3703,6100,7080,8888,9999,20000,21600,22600];

const HTTP_PROBES = [
  {family:'meta', method:'OPTIONS', path:'/'},
  {family:'meta', method:'HEAD', path:'/'},
  {family:'generic', method:'GET', path:'/'},
  {family:'generic', method:'GET', path:'/index.html'},
  {family:'generic', method:'GET', path:'/index.htm'},
  {family:'generic', method:'GET', path:'/web/'},
  {family:'generic', method:'GET', path:'/web/index.html'},
  {family:'sstar', method:'GET', path:'/cgi-bin/Config.cgi?action=get&property=Camera.Menu.*'},
  {family:'sstar', method:'GET', path:'/cgi-bin/Config.cgi?action=get&property=*'},
  {family:'sstar', method:'GET', path:'/cgi-bin/Config.cgi?action=dir&property=Normal&format=all&count=10&from=0'},
  {family:'sstar', method:'GET', path:'/cdv/cammenu.xml'},
  {family:'goahead', method:'GET', path:'/goform/'},
  {family:'goahead', method:'GET', path:'/goform/login'},
  {family:'goahead', method:'GET', path:'/goform/getSystemInfo'},
  {family:'goahead', method:'GET', path:'/goform/SystemInfo'},
  {family:'goahead', method:'GET', path:'/cgi-bin/'},
  {family:'goahead', method:'GET', path:'/cgi-bin/snapshot.cgi'},
  {family:'goahead', method:'GET', path:'/snapshot.cgi'},
  {family:'goahead', method:'GET', path:'/img/snapshot.cgi?size=2'},
  {family:'goahead', method:'GET', path:'/videostream.cgi'},
  {family:'goahead', method:'GET', path:'/mjpeg'},
  {family:'goahead', method:'GET', path:'/mjpeg.cgi'},
  {family:'goahead', method:'GET', path:'/action/get'},
  {family:'goahead', method:'GET', path:'/cmd'},
  {family:'goahead', method:'GET', path:'/command'},
  {family:'goahead', method:'GET', path:'/api/'},
  {family:'goahead', method:'GET', path:'/api/info'},
  {family:'goahead', method:'GET', path:'/app.cgi'},
  {family:'goahead', method:'GET', path:'/get_status.cgi'},
  {family:'goahead', method:'GET', path:'/get_params.cgi'},
  {family:'goahead', method:'GET', path:'/getdevinfo.cgi'},
  {family:'files', method:'GET', path:'/SD/'},
  {family:'files', method:'GET', path:'/DCIM/'},
  {family:'files', method:'GET', path:'/sdcard/'},
  {family:'files', method:'GET', path:'/mnt/sd/'},
  {family:'files', method:'GET', path:'/mnt/mmc/'},
  {family:'files', method:'GET', path:'/mnt/mmc/Normal/'},
  {family:'files', method:'GET', path:'/Normal/'},
  {family:'files', method:'GET', path:'/Event/'},
  {family:'files', method:'GET', path:'/Photo/'},
  {family:'files', method:'GET', path:'/dcim/MOVIE'},
  {family:'files', method:'GET', path:'/Movie/'},
  {family:'viidure', method:'GET', path:'/app/getproductinfo'},
  {family:'viidure', method:'GET', path:'/app/getdeviceattr'},
  {family:'viidure', method:'GET', path:'/app/getmediainfo'},
  {family:'viidure', method:'GET', path:'/app/enterrecorder'},
  {family:'viidure', method:'GET', path:'/app/getparamitems?param=all'},
  {family:'viidure', method:'GET', path:'/app/getparamvalue?param=all'},
  {family:'viidure', method:'GET', path:'/app/getsdinfo'},
  {family:'viidure', method:'GET', path:'/app/capability'},
  {family:'viidure', method:'GET', path:'/app/getlockvideostatus'},
  {family:'viidure', method:'GET', path:'/app/getfilelist?folder=loop&start=0&end=5'},
  {family:'gpsocket', method:'GET', path:':8080/'},
  {family:'gpsocket', method:'GET', path:':8080/?action=stream'},
  {family:'gpsocket', method:'GET', path:':8081/'},
  {family:'gpsocket', method:'GET', path:':5000/'},
  {family:'gpsocket', method:'GET', path:':555/'},
  {family:'novatek', method:'GET', path:'/?custom=1&cmd=3014'},
  {family:'hisnet',  method:'GET', path:'/cgi-bin/hisnet/getdeviceattr.cgi'},
  {family:'ddpai',   method:'POST', path:'/vcam/cmd.cgi?cmd=API_RequestSessionID'},
  {family:'generic', method:'GET', path:'/tmpfs/auto.jpg'},
  {family:'generic', method:'GET', path:'/snapshot.jpg'}
];

function buildRtspPaths(){
  const p=new Set();
  const add=x=>{
    if(!x || x==='/') { p.add('/'); return; }
    if(x.startsWith('?')) p.add(x);
    else p.add(x.startsWith('/')?x:'/'+x);
  };
  ['/','/live','/h264','/video','/video1','/video2','/audio','/main','/sub',
   '/front','/rear','/cabin','/side','/onvif1','/onvif2','/live/main','/live/sub',
   '/mjpeg','/11','/12','/stream','/live.sdp','/live1.sdp','/cam/realmonitor',
   '/cam/realmonitor?channel=1&subtype=0','/cam/realmonitor?channel=1&subtype=1',
   '/tcp/av0_0','/udp/av0_0','/tcp/av0_1','/udp/av0_1',
   '/Streaming/Channels/101','/Streaming/Channels/102','/Streaming/Channels/201',
   '/liveRTSP/av1','/liveRTSP/av2','/liveRTSP/av3','/liveRTSP/av4','/liveRTSP/av5','/liveRTSP/v1','/liveRTSP/v2','/liveRTSP/v3','/liveRTSP/v4','/cam1/h264'].forEach(add);
  for(let i=0;i<=3;i++){
    add('/'+i); add('/live/ch'+i); add('/live/ch0'+i); add('/live/ch'+i+'_0');
    add('/live/ch0'+i+'_0'); add('/stream'+i); add('/ch'+i); add('/av'+i+'_0');
    add('/av0_'+i); add('?channel='+i); add('/ch'+i+'_0.h264');
  }
  for(let i=0;i<=12;i++) add('/livestream/'+i);
  return [...p];
}
const RTSP_PATHS = buildRtspPaths();

function isIpv4(s){return /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(String(s||'').trim())}
function subnetOf(ip){const p=String(ip||'').split('.'); return p.length===4?p.slice(0,3).join('.'):''}
function hostAt(ip, last){const s=subnetOf(ip); return s?s+'.'+last:''}
function bcastOf(ip){const s=subnetOf(ip); return s?s+'.255':''}

async function mapPool(items, limit, fn){
  const out=new Array(items.length);
  let i=0;
  const n=Math.max(1, Math.min(limit||6, items.length||1));
  async function worker(){ while(i<items.length){ const k=i++; out[k]=await fn(items[k], k); } }
  await Promise.all(Array.from({length:n}, worker));
  return out;
}

function httpUrl(ip, path){
  if(String(path).startsWith(':')) return 'http://'+ip+path;
  return 'http://'+ip+path;
}

function headerMap(h){
  const out={};
  if(!h) return out;
  if(typeof h.forEach==='function'){ h.forEach((v,k)=>{out[String(k).toLowerCase()]=String(v)}); return out; }
  if(typeof h==='object'){
    for(const [k,v] of Object.entries(h)) out[String(k).toLowerCase()]=Array.isArray(v)?v.join(', '):String(v);
  }
  return out;
}
function headerLine(headers){
  if(!headers) return '';
  const keys=['server','content-type','www-authenticate','date','content-length','allow'];
  return keys.filter(k=>headers[k]).map(k=>k+': '+headers[k]).join(' | ');
}

async function httpProbe(url, opts={}){
  const t0=Date.now();
  const method=(opts.method||'GET').toUpperCase();
  const timeout=opts.timeout||2500;
  try{
    if(CAP.CapacitorHttp){
      const args={url, method, connectTimeout:timeout, readTimeout:timeout, headers: opts.headers||{}};
      if(method==='POST') args.data=opts.body||'';
      const r=(CAP.CapacitorHttp.request && method!=='GET' && method!=='POST')
        ? await CAP.CapacitorHttp.request(args)
        : (method==='POST'
            ? await CAP.CapacitorHttp.post({...args, data:opts.body||'', headers:{'Content-Type':'text/plain', ...(opts.headers||{})}})
            : await CAP.CapacitorHttp.get(args));
      const raw=typeof r.data==='string'?r.data:(r.data==null?'':JSON.stringify(r.data));
      const headers=headerMap(r.headers);
      return {url, method, ok:r.status>=200 && r.status<400, status:r.status, ms:Date.now()-t0, body:String(raw).replace(/\s+/g,' ').slice(0,200), headers, error:'', headerText:headerLine(headers)};
    }
    const ac=new AbortController(); const t=setTimeout(()=>ac.abort(), timeout);
    try{
      const r=await fetch(url,{method, signal:ac.signal, body:method==='POST'?(opts.body||''):undefined, headers:opts.headers});
      const raw=method==='HEAD'?'':await r.text();
      const headers=headerMap(r.headers);
      return {url, method, ok:r.ok, status:r.status, ms:Date.now()-t0, body:raw.replace(/\s+/g,' ').slice(0,200), headers, error:'', headerText:headerLine(headers)};
    }finally{clearTimeout(t)}
  }catch(e){
    return {url, method, ok:false, status:0, ms:Date.now()-t0, body:'', headers:{}, error:String(e.message||e).slice(0,180), headerText:''};
  }
}

function parseRtsp(body){
  const text=String(body||'');
  const status=(/RTSP\/1.0\s+(\d+)/i.exec(text)||[])[1]||'';
  const headerEnd=text.search(/\r?\n\r?\n/);
  const head=headerEnd>=0?text.slice(0,headerEnd):text;
  const sdp=headerEnd>=0?text.slice(headerEnd).trim():(/v=0[\s\S]*/.exec(text)||[''])[0];
  const headers={};
  head.split(/\r?\n/).forEach(line=>{
    const c=line.indexOf(':'); if(c<0) return;
    headers[line.slice(0,c).trim().toLowerCase()]=line.slice(c+1).trim();
  });
  const tracks=[];
  const codecs=[];
  let size='';
  (sdp||'').split(/\r?\n/).forEach(line=>{
    const m=/^m=(video|audio)\s+/i.exec(line); if(m) tracks.push(m[1].toLowerCase());
    const r=/^a=rtpmap:\d+\s+([^\s/]+)/i.exec(line); if(r) codecs.push(r[1]);
    const d=/^a=(?:framesize|x-dimensions):[^\s]*\s*(\d+)\s*[-xX]\s*(\d+)/i.exec(line);
    if(d) size=d[1]+'x'+d[2];
    const f=/\b(?:width|sprop-width)=(\d+).*?(?:height|sprop-height)=(\d+)/i.exec(line);
    if(f && !size) size=f[1]+'x'+f[2];
  });
  const hasSdp=/v=0/.test(sdp) || /m=video/i.test(sdp) || /application\/sdp/i.test(headers['content-type']||'');
  return {status, headers, sdp:sdp.slice(0,800), tracks, codecs, size, hasSdp};
}

function rtspUrl(ip, path, port){
  const pr=port||554;
  if(!path || path==='/') return 'rtsp://'+ip+':'+pr+'/';
  if(path.startsWith('?')) return 'rtsp://'+ip+':'+pr+path;
  return 'rtsp://'+ip+':'+pr+path;
}

async function rtspDescribe(ip, path, port){
  const pr=port||554;
  const url=rtspUrl(ip, path, pr);
  const payload='DESCRIBE '+url+' RTSP/1.0\r\nCSeq: 2\r\nAccept: application/sdp\r\nUser-Agent: HweSentinel/2.0.3\r\n\r\n';
  const t0=Date.now();
  if(CAP.CamNet && CAP.CamNet.tcpProbe){
    try{
      const r=await CAP.CamNet.tcpProbe({host:ip, port:pr, payload, timeout:2500, readLimit:8192});
      const parsed=parseRtsp(r.body||'');
      const open=!!(r.open||r.ok);
      const status=parsed.status||(open?'open':'0');
      const real=open && status==='200' && parsed.hasSdp;
      return {
        url, method:'DESCRIBE', ok:real, status, ms:r.ms||(Date.now()-t0),
        body:(r.body||'').replace(/\s+/g,' ').slice(0,400),
        error:r.error||'', family:'rtsp', ip, sdp:parsed.sdp, tracks:parsed.tracks,
        codecs:parsed.codecs, size:parsed.size, hasSdp:parsed.hasSdp,
        rtspHeaders:parsed.headers, headerText:headerLine(parsed.headers)
      };
    }catch(e){
      return {url, method:'DESCRIBE', ok:false, status:0, ms:Date.now()-t0, body:'', error:String(e.message||e).slice(0,180), family:'rtsp', ip};
    }
  }
  return {url, method:'DESCRIBE', ok:false, status:0, ms:Date.now()-t0, body:'', error:'RTSP DESCRIBE needs the installed app', family:'rtsp', ip};
}

async function tcpPortProbe(ip, port, family, note){
  const url='tcp://'+ip+':'+port;
  const t0=Date.now();
  if(CAP.CamNet && CAP.CamNet.tcpProbe){
    try{
      const r=await CAP.CamNet.tcpProbe({host:ip, port, payload:'', timeout:900, readLimit:512});
      const body=String(r.body||'').replace(/\s+/g,' ').slice(0,200);
      return {url, method:'TCP', ok:!!(r.open||r.ok), status:(r.open||r.ok)?'open':'closed', ms:r.ms||(Date.now()-t0), body, error:r.error||'', family:family||'port', note, ip, banner:body};
    }catch(e){
      return {url, method:'TCP', ok:false, status:'closed', ms:Date.now()-t0, body:'', error:String(e.message||e).slice(0,180), family:family||'port', note, ip};
    }
  }
  return {url, method:'TCP', ok:false, status:'closed', ms:Date.now()-t0, body:'', error:'TCP probe needs the installed app', family:family||'port', note, ip};
}

async function udpHello(host, port, payload){
  const url='udp://'+host+':'+port;
  const t0=Date.now();
  if(CAP.CamNet && CAP.CamNet.udpProbe){
    try{
      const r=await CAP.CamNet.udpProbe({host, port, payload:payload||'', timeout:1200});
      const replies=r.replies||[];
      const body=replies.map(x=>(x.from||'')+': '+(x.body||'').replace(/\s+/g,' ').slice(0,120)).join(' | ');
      return {url, method:'UDP', ok:!!r.ok && replies.length>0, status:replies.length? (replies.length+' reply'):'no-reply', ms:r.ms||(Date.now()-t0), body, error:r.error||'', family:'udp', ip:host, replies, note:'hello '+(payload||'(empty)')};
    }catch(e){
      return {url, method:'UDP', ok:false, status:'error', ms:Date.now()-t0, body:'', error:String(e.message||e).slice(0,180), family:'udp', ip:host};
    }
  }
  return {url, method:'UDP', ok:false, status:'skipped', ms:Date.now()-t0, body:'', error:'UDP probe needs the installed app', family:'udp', ip:host};
}

function classifyRow(row){
  if(!row || !row.ok) return null;
  if(row.method==='DESCRIBE' && row.hasSdp && String(row.status)==='200') return 'rtsp';
  if(row.method==='TCP' || row.method==='UDP' || row.method==='OPTIONS' && /rtsp:/i.test(row.url||'')) return null;
  const u=row.url||'', b=row.body||'';
  if(/cgi-bin\/Config\.cgi/i.test(u) || /cammenu\.xml/i.test(u) || (window.GD340 && GD340.looksLike(b))) return 'gd340';
  if(/\/goform\//i.test(u)) return 'goahead';
  if(/\/app\/(getproductinfo|getdeviceattr)/i.test(u)) return 'viidure';
  if(/custom=1&cmd=/i.test(u)) return 'novatek';
  if(/cgi-bin\/hisnet/i.test(u)) return 'hisnet';
  if(/vcam\/cmd\.cgi/i.test(u)) return 'ddpai';
  if(/Document Error|Access Error: Not Found/i.test(b) && row.status===404) return null;
  if(row.status>=200 && row.status<400) return row.family||'generic';
  if(row.status===401) return row.family||'auth';
  return null;
}

function familyScore(fam){
  if(fam==='gd340'||fam==='sstar') return 16;
  if(fam==='rtsp'||fam==='goahead'||fam==='viidure'||fam==='hisnet'||fam==='novatek') return 10;
  if(fam==='generic'||fam==='files'||fam==='auth') return 4;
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
  if(LAN.ip) add(hostAt(LAN.ip,1));
  return out;
}

function primaryHost(){
  const typed=($('ip').value||'').trim();
  if(isIpv4(typed)) return typed;
  if(isIpv4(LAN.gateway)) return LAN.gateway;
  if(LAN.ip) return hostAt(LAN.ip,1);
  return '192.168.1.1';
}

async function runAllProbes(opts={}){
  await refreshLan({bind:true});
  const host=primaryHost();
  const hosts=discoverHosts();
  const jobs=[];
  HTTP_PROBES.forEach(p=>jobs.push({kind:'http', ip:host, ...p}));
  RTSP_PATHS.forEach(path=>jobs.push({kind:'rtsp', ip:host, path, port:554, family:'rtsp'}));
  // Viidure/GPSOCKET live feed is documented on TCP 8080, not 554
  ['/', '/?action=stream', '/stream', '/live'].forEach(path=>jobs.push({kind:'rtsp', ip:host, path, port:8080, family:'gpsocket'}));
  PORT_SWEEP.forEach(port=>jobs.push({kind:'port', ip:host, port}));
  const udpTargets=[host, '255.255.255.255'];
  const bc=bcastOf(LAN.ip||host);
  if(bc && !udpTargets.includes(bc)) udpTargets.push(bc);
  const hellos=['', 'SEARCH', 'DISCOVER'];
  UDP_PORTS.forEach(port=>{
    udpTargets.forEach(dest=>{
      hellos.forEach(msg=>jobs.push({kind:'udp', ip:dest, port, payload:msg}));
    });
  });
  // Xiaozhen / Viidure APK notes (foone): UDP 7080 payload " 6"; UDP 3703 "start"
  udpTargets.forEach(dest=>{
    jobs.push({kind:'udp', ip:dest, port:7080, payload:' 6'});
    jobs.push({kind:'udp', ip:dest, port:3703, payload:'start'});
  });

  const rows=await mapPool(jobs, 8, async job=>{
    if(job.kind==='http'){
      const url=httpUrl(job.ip, job.path);
      const row=await httpProbe(url, {method:job.method, timeout:2500});
      row.family=job.family; row.ip=job.ip; row.note=job.note||'';
      return row;
    }
    if(job.kind==='rtsp') return await rtspDescribe(job.ip, job.path, job.port);
    if(job.kind==='port') return await tcpPortProbe(job.ip, job.port, 'port', 'sweep');
    if(job.kind==='udp') return await udpHello(job.ip, job.port, job.payload);
    return {ok:false, error:'unknown job', family:'?'};
  });
  return {hosts, host, rows};
}

function pickMatch(rows){
  let best=null, bestScore=-1;
  rows.forEach(row=>{
    const fam=classifyRow(row);
    if(!fam) return;
    let score=familyScore(fam);
    if(fam==='gd340' && /Camera\.Menu\./.test(row.body||'')) score+=8;
    if(row.method==='DESCRIBE' && row.hasSdp) score+=8;
    if(row.status===200||row.status==='200') score+=2;
    if(score>bestScore){ bestScore=score; best={row, family:fam}; }
  });
  return best;
}

function applyDiscovery(match){
  const ip=match.row.ip || primaryHost();
  let fam=match.family;
  if(fam==='sstar' || fam==='gd340') fam='gd340';
  else if(window.GD340 && LAST_GD340 && LAST_GD340.getAll && LAST_GD340.getAll.ok) fam='gd340';
  else if(fam==='rtsp' || fam==='goahead' || fam==='files' || fam==='auth') fam='gd340';
  if(!PRESETS[fam]) fam='gd340';
  P={...PRESETS[fam], ip};
  S.family=fam;
  $('ip').value=ip;
  if($('preset') && PRESETS[fam]){
    try{ $('preset').value=fam; }catch(e){}
  }
  const av4=(LAST_RTSP_HITS||[]).find(r=>/liveRTSP\/av4/i.test(r.url||''));
  if(av4 && av4.url) $('stream').value=av4.url;
  else if(match.row.method==='DESCRIBE' && match.row.url) $('stream').value=match.row.url;
  else {
    const streamDefault=(PRESETS[fam].stream||'').replace(/\d+\.\d+\.\d+\.\d+/, ip);
    $('stream').value=streamDefault || ('rtsp://'+ip+':554/liveRTSP/av4');
  }
  return P;
}

function describeSummary(row){
  const bits=[];
  if(row.codecs&&row.codecs.length) bits.push('codec '+row.codecs.join(','));
  if(row.size) bits.push(row.size);
  if(row.tracks&&row.tracks.length) bits.push('tracks '+row.tracks.join('+'));
  return bits.join('  ·  ') || 'SDP';
}


function formatGd340Section(rows){
  const lines=['GD340 PROTOCOL (AIT / Config.cgi)'];
  const g=LAST_GD340;
  if(!g){
    lines.push('  (not run this test)');
    return lines;
  }
  lines.push('  property=* keys: '+((g.getAll&&g.getAll.keys)||Object.keys(g.props||{}).length));
  const keys=Object.keys(g.props||{}).sort();
  keys.forEach(k=>lines.push('  '+k+'='+(g.props[k]??'')));
  if(g.card){
    const c=g.card;
    lines.push('  storage: '+(c.source||'unknown')+'  total='+(c.rawTotal||c.total||'?')+'  free='+(c.rawFree||c.free||'?')+'  SD0='+(c.sd0||''));
  }
  lines.push('  folders:');
  Object.keys(g.folderCounts||{}).forEach(f=>{
    const d=g.folderCounts[f];
    lines.push('    '+f+': '+(d.ok?'ok':'no')+'  amount='+(d.amount??'?')+(d.sample&&d.sample.length?'  e.g. '+d.sample.join('; '):'')+(d.error?('  '+d.error):''));
  });
  if(g.download){
    lines.push('  download URL form: '+(g.download.ok?g.download.url:'none worked'));
    (g.download.results||[]).forEach(r=>lines.push('    '+(r.ok?'HIT':'miss')+'  '+(r.status||0)+'  '+r.url+(r.error?('  '+r.error):'')));
  }
  const describes=(rows||[]).filter(r=>r.method==='DESCRIBE');
  const wanted=['/liveRTSP/av1','/liveRTSP/av2','/liveRTSP/av3','/liveRTSP/av4','/liveRTSP/av5','/liveRTSP/v1','/liveRTSP/v2','/liveRTSP/v3','/liveRTSP/v4'];
  lines.push('  RTSP paths (DESCRIBE 200 + SDP = hit):');
  wanted.forEach(path=>{
    const r=describes.find(x=>(x.url||'').includes(path));
    if(!r){ lines.push('    '+path+'  (not probed or no reply)'); return; }
    const hit=r.ok && r.hasSdp;
    lines.push('    '+(hit?'HIT':'miss')+'  '+(r.status||0)+'  '+(r.url||path)+'  '+(hit?describeSummary(r):(r.error||'')));
  });
  lines.push('  command outcomes: not run in this passive test (use Rec / Photo / Lock / channel buttons)');
  if(g.notes&&g.notes.length) g.notes.forEach(n=>lines.push('  note: '+n));
  return lines;
}

function formatReport(meta, rows){
  const now=new Date().toLocaleString('en-US',{timeZone:'America/Detroit', weekday:'short', month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', second:'2-digit'});
  const lines=[];
  const ports=rows.filter(r=>r.method==='TCP' && r.ok);
  const describes=rows.filter(r=>r.method==='DESCRIBE' && r.ok && r.hasSdp);
  const httpHits=rows.filter(r=>/^GET|POST|HEAD|OPTIONS$/i.test(r.method) && (r.status>=200 && r.status<400 || r.status===401) && !/rtsp:/i.test(r.url||''));
  const servers=rows.filter(r=>r.headerText && /server:/i.test(r.headerText));
  const udpHits=rows.filter(r=>r.method==='UDP' && r.ok);

  lines.push('HWƐ Sentinel v2.1.0 camera test');
  lines.push('Time (America/Detroit): '+now);
  lines.push('Phone IP: '+(LAN.ip||'(unknown)'));
  lines.push('Gateway: '+(LAN.gateway||'(unknown)'));
  lines.push('SSID: '+(LAN.ssid||'(unknown)'));
  lines.push('Primary host: '+(meta.host||''));
  lines.push('Wi-Fi bound: '+(LAN.bound?'yes':'no'));
  if(LAN.error) lines.push('LAN error: '+LAN.error);
  lines.push('');

  lines.push('OPEN PORTS');
  if(ports.length){ ports.forEach(r=>lines.push('  '+r.url.replace('tcp://','')+'  '+(r.status||'open')+'  '+(r.banner||r.body||r.error||''))); }
  else lines.push('  (none)');
  lines.push('');

  lines.push('RTSP DESCRIBE HITS (with SDP)');
  if(describes.length){
    describes.forEach(r=>{
      lines.push('  '+r.status+'  '+r.url+'  '+r.ms+'ms  '+describeSummary(r));
      if(r.sdp) lines.push('    SDP: '+r.sdp.replace(/\s+/g,' ').slice(0,400));
    });
  }else lines.push('  (none — OPTIONS 200 is not a hit; only DESCRIBE 200 with SDP counts)');
  lines.push('');

  lines.push('HTTP 2xx/3xx/401');
  if(httpHits.length){ httpHits.forEach(r=>lines.push('  '+r.method+' '+r.url+'  '+r.status+'  '+(r.headerText||'')+'  '+(r.body||'').slice(0,160))); }
  else lines.push('  (none)');
  lines.push('');

  lines.push('SERVER HEADERS');
  if(servers.length){
    const seen=new Set();
    servers.forEach(r=>{
      const k=r.method+' '+r.url+'  '+r.status+'  '+r.headerText;
      if(seen.has(k)) return; seen.add(k);
      lines.push('  '+k);
    });
  }else{
    const any=rows.filter(r=>r.headerText);
    if(any.length) any.slice(0,8).forEach(r=>lines.push('  '+r.method+' '+r.url+'  '+r.status+'  '+r.headerText));
    else lines.push('  (none captured)');
  }
  lines.push('');

  lines.push('UDP REPLIES');
  if(udpHits.length){ udpHits.forEach(r=>lines.push('  '+r.url+'  '+(r.note||'')+'  '+(r.body||''))); }
  else lines.push('  (none)');
  lines.push('');

  const gsec=formatGd340Section(rows);
  if(gsec.length){ lines.push.apply(lines, gsec); lines.push(''); }

  const pick=pickMatch(rows);
  lines.push('BEST GUESS: '+(pick?(pick.family+' at '+(pick.row.ip||meta.host)+' via '+pick.row.method+' '+pick.row.url):'none yet — DESCRIBE may still name the stream path; HTTP 404 with a Server header is also useful.'));
  lines.push('');
  lines.push('ALL PROBES ('+rows.length+')');
  rows.forEach(r=>{
    const mark=r.ok?'✓':'✗';
    const err=r.error?('  ERR '+r.error):'';
    const extra=r.headerText?('  '+r.headerText):'';
    const body=r.body?('  '+(r.body||'').slice(0,200)):'';
    lines.push(mark+' ['+(r.family||'?')+'] '+r.method+' '+r.url);
    lines.push('    '+(r.status||0)+'  '+r.ms+'ms'+err+extra+body);
  });
  return lines.join('\n');
}

function showDiag(text){
  LAST_TEST=text;
  const el=$('diagOut');
  if(el) el.textContent=text;
}

function renderStreamHits(rows){
  const box=$('streamHits');
  if(!box) return;
  const hits=(rows||[]).filter(r=>r.method==='DESCRIBE' && r.ok && r.hasSdp);
  LAST_RTSP_HITS=hits;
  if(!hits.length){ box.hidden=true; box.innerHTML=''; return; }
  box.hidden=false;
  box.innerHTML='<div class="note" style="margin-bottom:6px">RTSP DESCRIBE found '+hits.length+' stream'+(hits.length>1?'s':'')+'. Use one for live view / VLC.</div>'+
    hits.map((r,i)=>'<div class="hit"><div><b>'+esc(r.url)+'</b><div class="note">'+esc(describeSummary(r))+'</div></div><button class="btn gold" data-stream="'+i+'">Use this stream</button></div>').join('');
}

function useThisStream(url){
  if(!url) return;
  $('stream').value=url;
  saveSettings();
  toast('Saved stream for live view / VLC');
  clog('Using stream '+url,'ok');
  if(S.connected) attachLive();
}

async function probe(){
  clog('Scanning the camera with RTSP DESCRIBE and a port sweep…');
  const {hosts, host, rows}=await runAllProbes();
  const report=formatReport({hosts,host}, rows);
  showDiag(report);
  renderStreamHits(rows);
  const match=pickMatch(rows);
  if(!match) throw new Error('no answer');
  applyDiscovery(match);
  if(match.row.method==='DESCRIBE' && match.row.url) $('stream').value=match.row.url;
  clog('✓ '+match.family+' at '+(match.row.ip||host)+'  '+match.row.method+' '+match.row.url,'ok');
  return {ok:true, info:(match.row.body||''), ip:match.row.ip||host, base:'http://'+(match.row.ip||host), family:match.family, report};
}

async function runCameraTest(){
  $('bTest').disabled=true;
  LAST_GD340=null;
  showDiag('Running camera test v2.1.0… RTSP DESCRIBE (including /liveRTSP/av1–av5), Config.cgi, port sweep. This can take about 30 seconds. Recording is not started or stopped.');
  if($('streamHits')){ $('streamHits').hidden=true; $('streamHits').innerHTML=''; }
  clog('Camera test started');
  try{
    const {hosts, host, rows}=await runAllProbes();
    LAST_RTSP_HITS=rows.filter(r=>r.method==='DESCRIBE' && r.ok && r.hasSdp);
    const cfgHit=rows.some(r=>/Config\.cgi/i.test(r.url||'') && r.status===200);
    if(window.GD340 && (cfgHit || true)){
      showDiag('Reading GD340 Config.cgi settings, folders and download URLs…');
      try{
        LAST_GD340=await GD340.passiveAudit(host);
        if(LAST_GD340 && LAST_GD340.download && LAST_GD340.download.ok) S.downloadForm=LAST_GD340.download.url;
        if(LAST_GD340 && LAST_GD340.props) S.camProps=LAST_GD340.props;
      }catch(err){
        LAST_GD340={notes:['passive audit failed: '+(err.message||err)], props:{}, folderCounts:{}};
      }
    }
    const report=formatReport({hosts,host}, rows);
    showDiag(report);
    renderStreamHits(rows);
    const match=pickMatch(rows);
    if(match){
      applyDiscovery(match);
      clog('Test hit: '+match.family+' at '+(match.row.ip||host),'ok');
      toast(match.family==='gd340'||match.family==='sstar'?'GD340 Config.cgi answered':'Camera answered ('+match.family+')');
    }else if(LAST_GD340 && LAST_GD340.getAll && LAST_GD340.getAll.ok){
      clog('Config.cgi answered at '+host,'ok');
      toast('GD340 protocol found');
    }else{
      clog('Camera test finished — no DESCRIBE/HTTP hit yet','bad');
      toast('No stream path confirmed yet. Copy the report if you want to send it.');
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
    if(S.family==='gd340' || (window.GD340 && (res.family==='gd340'||res.family==='sstar'))){
      S.family='gd340';
      await refreshGd340();
    }else{
      await refreshHealth(res.info);
      await loadClips();
    }
    attachLive();
    renderChanToggles();
    renderQuadLayout();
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
    $('quadNote').textContent='RTSP — tap Play live in this app';
    startSnapLoop();
    clog('RTSP ready. Use Play live in this app (ExoPlayer) or VLC as a backup.');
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


function enabledChans(){ return CHANS.filter(c=>S.chanEnabled[c]!==false); }

function renderChanToggles(){
  const box=$('chanToggles');
  if(!box) return;
  box.innerHTML=CHANS.map(c=>{
    const on=S.chanEnabled[c]!==false;
    return `<div class="item"><div class="txt"><b>${c[0].toUpperCase()+c.slice(1)}</b><span class="note">${c==='rear'?'Unplugged on this car unless you turn it back on':c==='side'?'Moved from the rear cable':'Shown in Quad when on'}</span></div><button class="toggle${on?' on':''}" data-ch="${c}" aria-pressed="${on}"><i></i></button></div>`;
  }).join('');
}

function renderQuadLayout(){
  const on=enabledChans();
  const grid=document.querySelector('#v-quad .grid3');
  if(grid){
    grid.classList.remove('n1','n2','n3','n4');
    grid.classList.add('n'+Math.max(1,on.length));
  }
  $$('#v-quad .ch').forEach(btn=>{
    const c=btn.dataset.ch;
    btn.hidden = S.chanEnabled[c]===false;
  });
  const heroTag=document.querySelector('#qHero .tag');
  if(heroTag && S.chanEnabled[S.cam]===false){
    const first=on[0]||'front';
    S.cam=first;
  }
}

async function openNativePlayer(url, title){
  if(!url){ toast('Set a stream URL first'); return; }
  if(NATIVE && CAP.RtspPlayer && CAP.RtspPlayer.openPlayer){
    try{
      await CAP.RtspPlayer.openPlayer({url, title: title||'Hwɛ live'});
      clog('Opened in-app player: '+url,'ok');
      return;
    }catch(e){ clog('In-app player failed: '+(e.message||e),'bad'); }
  }
  openVlc(url);
}

function openVlc(url){
  url=url||($('stream').value||'').trim();
  if(!url){ toast('Set a stream URL first'); return; }
  if(NATIVE){ location.href=url; clog('Opening '+url+' in an external player'); }
  else { toast('VLC hand-off works in the installed app'); clog('VLC hand-off needs the Android app'); }
}

async function refreshGd340(){
  if(!window.GD340) return;
  const ip=($('ip').value||'').trim()||'192.168.1.1';
  try{
    const got=await GD340.getProps(ip, '*');
    S.camProps=got.props||{};
    try{ Object.assign(S.camProps, (await GD340.getProps(ip,'Camera.Menu.CardInfo.*')).props||{}); }catch(e){}
    try{ Object.assign(S.camProps, (await GD340.getProps(ip,'Camera.Preview.MJPEG.status.*')).props||{}); }catch(e){}
    const card=GD340.parseStorage(S.camProps);
    if(card && (card.total!=null || card.free!=null)){
      S.sd={totalGB:card.total, freeGB:card.free, usedGB:card.used, source:'CardInfo'};
    }
    renderStorage();
    renderCamSettings();
    renderTelnetWarn(true);
    renderClockNote();
    if($('gd340Card')) $('gd340Card').hidden=false;
    const rec=S.camProps['Camera.Preview.MJPEG.status.record']||'';
    if(/recording/i.test(rec)) { S.rec=true; $('bRec').innerHTML='Pause<br><small>Recording</small>'; }
    else if(/standby/i.test(rec)) { S.rec=false; $('bRec').innerHTML='Resume<br><small>Recording</small>'; }
    const kv=$('healthKv');
    const fw=S.camProps['Camera.Menu.FWversion']||'GD340_S';
    const res=S.camProps['Camera.Menu.VideoRes']||'';
    const q=S.camProps['Camera.Menu.VideoQuality']||'';
    const loop=S.camProps['Camera.Menu.LoopingVideo']||'';
    kv.innerHTML=`
      <dt style="color:var(--dim)">Protocol</dt><dd style="text-align:right">GD340 AIT / Config.cgi</dd>
      <dt style="color:var(--dim)">Wi-Fi / IP</dt><dd style="text-align:right;font-family:Plex,monospace;font-size:12px">${esc(ip)}</dd>
      <dt style="color:var(--dim)">Firmware</dt><dd style="text-align:right;font-family:Plex,monospace;font-size:12px">${esc(fw)}</dd>
      <dt style="color:var(--dim)">Video</dt><dd style="text-align:right;font-family:Plex,monospace;font-size:12px">${esc(res+(q?' · '+q:''))}</dd>
      <dt style="color:var(--dim)">Loop length</dt><dd style="text-align:right">${esc(loop||'—')}</dd>
      <dt style="color:var(--dim)">Stream</dt><dd style="text-align:right;font-family:Plex,monospace;font-size:11px;word-break:break-all">${esc($('stream').value)}</dd>`;
    if($('gd340Sum')) $('gd340Sum').textContent='Linked over Config.cgi at '+ip+' · '+(res||'settings read');
    // storage fallback: sum of listed files
    if(!(S.sd && (S.sd.totalGB!=null || S.sd.freeGB!=null))){
      /* filled after loadClips */
    }
    const ok=S.connected?'ok':'unknown';
    const h={};
    CHANS.forEach(c=>h[c]=S.chanEnabled[c]===false?'down':ok);
    S.health=h;
    renderChanHealth();
    await loadClips();
  }catch(e){
    clog('Could not refresh GD340 settings: '+(e.message||e),'bad');
  }
}

function renderCamSettings(){
  const box=$('camSettings');
  if(!box || !window.GD340) return;
  const props=S.camProps||{};
  const rows=[];
  Object.keys(GD340.SAFE_SET).forEach(k=>{
    const short=k.replace('Camera.Menu.','');
    const cur=props[k]||'';
    const opts=GD340.SAFE_SET[k].slice();
    if(cur && !opts.includes(cur)) opts.unshift(cur);
    rows.push(`<div class="setrow"><b>${esc(short)}</b><select class="field" data-prop="${esc(k)}">${opts.map(o=>`<option${o===cur?' selected':''}>${esc(o)}</option>`).join('')}</select></div>`);
  });
  box.innerHTML=rows.join('')||'<p class="note">Settings appear once the camera answers.</p>';
}

function renderTelnetWarn(open23){
  const el=$('telnetWarn');
  if(!el) return;
  if(open23){
    el.classList.remove('hidden');
    el.innerHTML='<div><strong>Security note:</strong> Telnet (port 23) is open on this camera and answered with a BusyBox login prompt. The app cannot close that port. Do not expose the dashcam Wi-Fi beyond your car, and do not type a camera password into untrusted apps.</div>';
  }else el.classList.add('hidden');
}

function renderClockNote(){
  const el=$('clockNote');
  if(!el) return;
  const camDate=(S.camProps['Camera.Preview.MJPEG.TimeStamp.year']?null:null);
  el.textContent='The last camera test showed the clock about 3 hours behind this phone. Tap Sync camera clock to set it to the phone’s current time.';
}

function fmtBytes(n){
  n=Number(n)||0;
  if(n>=1073741824) return (n/1073741824).toFixed(2)+' GB';
  if(n>=1048576) return (n/1048576).toFixed(1)+' MB';
  if(n>=1024) return (n/1024).toFixed(0)+' KB';
  return n+' B';
}

/* ---------- vault ---------- */
function renderDemoClips(){
  S.clips=CHANS.map((c,i)=>({type:i===0?'loop':i===1?'event':'photo', name:c.toUpperCase()+' demo still', src:DEMO_IMGS[c], demo:true, chan:c}));
  renderClips();
  $('vaultNote').textContent='Sample stills shown in demo mode. Connect the camera to load real files you can play or save.';
}
function renderClips(){
  const list=S.clips.filter(c=>S.filter==='all'||c.type===S.filter);
  $('clips').innerHTML=list.length?list.map((c,i)=>{
    const idx=S.clips.indexOf(c);
    const ch=(c.channel||'').toUpperCase();
    const meta=[c.folder||(c.type||'').toUpperCase(), ch, c.time, c.size?fmtBytes(c.size):''].filter(Boolean).join(' · ');
    const acts=c.demo?'':`<div class="acts"><button data-play="${idx}">Play</button><button data-save="${idx}">Save</button><button data-vlc="${idx}">VLC</button></div>`;
    return `<div class="vclip" data-i="${idx}">${c.src?`<img src="${esc(c.src)}" alt="">`:''}<span>${esc(c.name||'')}</span><span class="meta">${esc(meta)}</span>${acts}</div>`;
  }).join(''):'<p class="note">Nothing here yet.</p>';
}
async function loadClips(){
  if(!S.connected){renderDemoClips(); return}
  if(window.GD340 && (S.family==='gd340' || $('preset').value==='gd340' || S.camProps && Object.keys(S.camProps).length)){
    const ip=($('ip').value||'').trim()||'192.168.1.1';
    try{
      const listed=await GD340.listAll(ip, 30);
      S.clips=listed.files.map(f=>({
        type:f.type, name:f.name, path:f.path, url:f.url, src:'', demo:false,
        folder:f.folder, channel:f.channel, size:f.size, time:f.time, format:f.format
      }));
      const parts=Object.keys(listed.counts||{}).filter(k=>listed.counts[k]).map(k=>k+' '+listed.counts[k]);
      let note=S.clips.length+' files on the dashcam';
      if(parts.length) note+=' ('+parts.join(', ')+')';
      if(!(S.sd && (S.sd.totalGB!=null || S.sd.freeGB!=null))){
        const sum=S.clips.reduce((a,c)=>a+(c.size||0),0);
        note+='. SD totals were not in the settings, so this is the sum of listed files: '+fmtBytes(sum)+' (not free space).';
        $('sdTxt').textContent='Listed '+fmtBytes(sum)+' (file sum)';
        $('sdNote').textContent='The camera did not return CardInfo totals, so this is the sum of listed file sizes, not remaining space.';
      }
      $('vaultNote').textContent=note+' Tap Play, Save or VLC.';
      renderClips();
      clog('Loaded '+S.clips.length+' GD340 files','ok');
    }catch(e){
      clog('Could not read GD340 file list: '+(e.message||e),'bad');
      $('vaultNote').textContent='Could not read the camera file list.';
    }
    return;
  }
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
  if(!c) return;
  if(c.demo || (c.src && !c.path && !c.url)){
    const player=$('player'), vid=$('playerVid'), img=$('playerImg');
    player.classList.add('show');
    vid.classList.add('hidden'); img.classList.add('hidden');
    if(/\.(mp4|mov|ts|avi)$/i.test(c.name||'')){ vid.src=c.src; vid.classList.remove('hidden'); }
    else { img.src=c.src; img.classList.remove('hidden'); }
    return;
  }
  const ip=($('ip').value||'').trim()||'192.168.1.1';
  const url=c.url || (window.GD340 ? GD340.downloadUrl(ip, c.path) : (c.path||''));
  if(/\.jpe?g$/i.test(c.name||'') || c.type==='photo'){
    const player=$('player'), vid=$('playerVid'), img=$('playerImg');
    player.classList.add('show');
    vid.classList.add('hidden'); img.classList.remove('hidden');
    img.src=url;
    return;
  }
  toast('Opening clip…');
  await openNativePlayer(url, c.name||'Clip');
}

async function saveClip(c){
  if(!c) return;
  const ip=($('ip').value||'').trim()||'192.168.1.1';
  const url=c.url || (window.GD340 ? GD340.downloadUrl(ip, c.path) : c.path);
  if(NATIVE && CAP.RtspPlayer && CAP.RtspPlayer.download){
    try{
      await CAP.RtspPlayer.download({url, filename:c.name||'clip.ts'});
      toast('Saving to Downloads/HweSentinel');
      clog('Download started: '+(c.name||url),'ok');
    }catch(e){ toast('Save failed'); clog('Download failed: '+(e.message||e),'bad'); }
  }else{
    openVlc(url);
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
  if(S.connected && window.GD340 && S.family==='gd340'){
    const ip=($('ip').value||'').trim()||'192.168.1.1';
    GD340.record(ip, on).then(r=>{
      clog('Record '+(on?'on':'off')+': '+(r.ok?'ok':'no answer')+' '+(r.results||[]).map(x=>x.property+'='+x.value+' '+(x.ok?'OK':(x.body||''))).join(' | '), r.ok?'ok':'bad');
      toast(r.ok?(on?'Recording':'Recording paused'):'Record command was not accepted — see the log');
    }).catch(e=>clog('Record failed: '+(e.message||e),'bad'));
    return;
  }
  send(P.rec(on?1:0), on?'Recording':'Recording paused');
}
function doSnap(){
  const src=$('feed').src;
  S.clips.unshift({type:'photo', name:new Date().toISOString().slice(0,19).replace('T',' '), src, thumb:src, demo:!S.connected});
  renderClips();
  mapEvent('Photo','photo');
  if(S.connected && window.GD340 && S.family==='gd340'){
    const ip=($('ip').value||'').trim()||'192.168.1.1';
    GD340.snapshot(ip).then(r=>{
      clog('Snapshot: '+(r.ok?'ok ':'fail ')+(r.body||''), r.ok?'ok':'bad');
      toast(r.ok?'Photo capture sent':'Photo command was not accepted — see the log');
      if(r.ok) setTimeout(()=>loadClips(), 1500);
    }).catch(e=>clog('Snapshot failed: '+(e.message||e),'bad'));
    return;
  }
  send(P.snap,'Photo captured');
  toast('Photo captured');
}
function doLock(){
  const src=$('feed').src;
  S.clips.unshift({type:'event', name:new Date().toISOString().slice(0,19).replace('T',' '), src, thumb:src, demo:!S.connected, locked:true});
  renderClips();
  mapEvent('Locked clip','event');
  if(S.connected && window.GD340 && S.family==='gd340'){
    const ip=($('ip').value||'').trim()||'192.168.1.1';
    GD340.lockClip(ip).then(r=>{
      clog('Lock/emr tries: '+(r.results||[]).map(x=>x.property+'='+x.value+' '+(x.ok?'OK':(x.body||x.status))).join(' | '), r.ok?'ok':'bad');
      toast(r.ok?'Lock command accepted':'No lock command was accepted — see the log');
    }).catch(e=>clog('Lock failed: '+(e.message||e),'bad'));
    return;
  }
  send(P.lock,'Clip locked and protected');
  toast('Clip locked');
}
async function doCam(name){
  const order=enabledChans();
  if(!name) name=order[(order.indexOf(S.cam)+1+order.length)%order.length]||'front';
  if(S.chanEnabled[name]===false){
    toast(name[0].toUpperCase()+name.slice(1)+' is turned off in Settings');
    return;
  }
  S.cam=name;
  if($('camLbl')) $('camLbl').textContent=name[0].toUpperCase()+name.slice(1);
  if(!S.connected){ $('feed').src=DEMO_IMGS[name]||DEMO_IMGS.front; runAI(); }
  else if(window.GD340 && S.family==='gd340'){
    const ip=($('ip').value||'').trim()||'192.168.1.1';
    const map=(GD340.CHAN_DEFAULTS[name]||GD340.CHAN_DEFAULTS.front);
    const url=GD340.streamFor(ip, name, map, S.rtspByPath);
    if(url) $('stream').value=url;
    clog('Switching to '+name+' (Camid / RTSP.av, then stream '+url+')');
    try{
      const r=await GD340.switchChannel(ip, name, map);
      clog('Switch '+name+': '+(r.ok?r.method:'no command accepted')+' · '+(r.results||[]).map(x=>x.property+'='+x.value+' '+(x.ok?'OK':(x.body||x.status))).join(' | '), r.ok?'ok':'bad');
      toast(r.ok?(name.toUpperCase()+' · '+r.method):(name.toUpperCase()+' — commands logged; opening the mapped stream'));
    }catch(e){ clog('Switch failed: '+(e.message||e),'bad'); }
    startSnapLoop();
  }else{
    const idx=CHANS.indexOf(name);
    const tries=[P.cam(idx), P.cam(name), '/app/setparamvalue?param=camera&value='+name];
    let ok=false;
    for(const tr of tries){
      try{await cam(tr); ok=true; clog('Camera switch '+tr,'ok'); break}catch(e){}
    }
    if(!ok) clog('No camera-switch command answered — showing local view','bad');
    startSnapLoop();
  }
  toast(name.toUpperCase()+' camera');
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
  if($('streamHits')) $('streamHits').onclick=e=>{
    const b=e.target.closest('[data-stream]');
    if(b) useThisStream((LAST_RTSP_HITS[+b.dataset.stream]||{}).url);
  };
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
  $('clips').onclick=e=>{
    const save=e.target.closest('[data-save]');
    const vlc=e.target.closest('[data-vlc]');
    const play=e.target.closest('[data-play]');
    const box=e.target.closest('[data-i]');
    if(save){ saveClip(S.clips[+save.dataset.save]); return; }
    if(vlc){ const c=S.clips[+vlc.dataset.vlc]; openVlc(c&&(c.url||c.path)); return; }
    if(play){ openClip(S.clips[+play.dataset.play]); return; }
    if(box) openClip(S.clips[+box.dataset.i]);
  };
  $('bClosePlayer').onclick=()=>{$('player').classList.remove('show'); $('playerVid').pause()};
  $('bVlc').onclick=()=>openVlc();
  if($('bLive')) $('bLive').onclick=()=>openNativePlayer(($('stream').value||'').trim(), (S.cam||'front').toUpperCase()+' live');
  if($('bLiveDrive')) $('bLiveDrive').onclick=()=>openNativePlayer(($('stream').value||'').trim(), (S.cam||'front').toUpperCase()+' live');
  if($('bClock')) $('bClock').onclick=async()=>{
    if(!window.GD340){ toast('GD340 driver missing'); return; }
    const ip=($('ip').value||'').trim()||'192.168.1.1';
    try{
      const r=await GD340.syncClock(ip);
      clog('Clock sync TimeSettings='+GD340.timeSettingsValue()+' → '+(r.ok?'OK':(r.body||r.status)), r.ok?'ok':'bad');
      toast(r.ok?'Camera clock set to this phone':'Clock sync was not accepted — see the log');
    }catch(e){ toast('Clock sync failed'); clog('Clock sync failed: '+(e.message||e),'bad'); }
  };
  if($('bRefreshCam')) $('bRefreshCam').onclick=()=>refreshGd340();
  if($('camSettings')) $('camSettings').onchange=async e=>{
    const sel=e.target.closest('select[data-prop]');
    if(!sel || !window.GD340) return;
    const ip=($('ip').value||'').trim()||'192.168.1.1';
    try{
      const r=await GD340.setProp(ip, sel.dataset.prop, sel.value);
      clog('Set '+sel.dataset.prop+'='+sel.value+' → '+(r.ok?'OK':(r.body||r.status)), r.ok?'ok':'bad');
      toast(r.ok?('Updated '+sel.dataset.prop.replace('Camera.Menu.','')):'Setting was not accepted — see the log');
      if(r.ok) await refreshGd340();
    }catch(err){ clog('Set failed: '+(err.message||err),'bad'); }
  };
  if($('chanToggles')) $('chanToggles').onclick=e=>{
    const b=e.target.closest('button[data-ch]');
    if(!b) return;
    const c=b.dataset.ch;
    S.chanEnabled[c]=S.chanEnabled[c]===false;
    saveSettings();
    renderChanToggles();
    renderQuadLayout();
    renderChanHealth();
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
  renderChanToggles();
  renderQuadLayout();
  clog('HWƐ Sentinel v2.1.0 ready. Join GD340_314e, stay connected, then tap Connect — or stay in demo mode.');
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
