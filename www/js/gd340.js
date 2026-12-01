/* HWƐ Sentinel GD340 AIT / SStar Config.cgi driver */
(function (root) {
  'use strict';

  const CGI = '/cgi-bin/Config.cgi';
  const DIR_FOLDERS = ['Normal', 'Event', 'Photo', 'Emr', 'Lock', 'Parking', 'Movie'];
  const RTSP_PATHS = ['/liveRTSP/av1','/liveRTSP/av2','/liveRTSP/av3','/liveRTSP/av4','/liveRTSP/av5','/liveRTSP/v1','/liveRTSP/v2','/liveRTSP/v3','/liveRTSP/v4'];
  const SAFE_SET = {
    'Camera.Menu.VideoRes': ['1440P30FPS','1080P30FPS','1080P30fps','720P30FPS','720P30fps'],
    'Camera.Menu.VideoQuality': ['Super Fine','Fine','Normal','NORMAL'],
    'Camera.Menu.LoopingVideo': ['1MIN','2MIN','3MIN','5MIN','10MIN'],
    'Camera.Menu.SoundRecord': ['ON','OFF'],
    'Camera.Menu.MicSensitivity': ['Standard','High','Low','OFF'],
    'Camera.Menu.DateLogoStamp': ['ON','OFF','DATE'],
    'Camera.Menu.GSensor': ['OFF','LOW','MID','HIGH'],
    'Camera.Menu.WarningTone': ['ON','OFF']
  };
  const CHAN_DEFAULTS = {
    front: {enabled:true,  folder:'CH1', camids:['front','CH1','1','cam1'], avs:['4','1']},
    rear:  {enabled:false, folder:'CH2', camids:['rear','CH2','2','cam2'],  avs:['5','2']},
    cabin: {enabled:true,  folder:'CH3', camids:['cabin','inside','CH3','3','cam3'], avs:['3','1']},
    side:  {enabled:true,  folder:'CH4', camids:['side','left','right','CH4','4','cam4'], avs:['2','1']}
  };

  let queue = Promise.resolve();
  const state = {
    ip: '192.168.1.1',
    props: {},
    lastCgi: '',
    downloadForm: null,
    dir: {},
    rtsp: {},
    commandLog: []
  };

  function cap(){ return (root.Capacitor && root.Capacitor.Plugins) || {}; }

  function enqueue(fn){
    const run = queue.then(fn, fn);
    queue = run.then(() => {}, () => {});
    return run;
  }

  async function rawGet(url, opts){
    opts = opts || {};
    const timeout = opts.timeout || 8000;
    const method = (opts.method || 'GET').toUpperCase();
    const headers = Object.assign({}, opts.headers || {});
    const CAP = cap();
    if (CAP.CapacitorHttp) {
      const args = {url, method, connectTimeout: timeout, readTimeout: timeout, headers, responseType: 'text'};
      if (method === 'POST') args.data = opts.body || '';
      const r = (method === 'GET') ? await CAP.CapacitorHttp.get(args)
        : (method === 'POST') ? await CAP.CapacitorHttp.post(args)
        : await CAP.CapacitorHttp.request(args);
      const data = (typeof r.data === 'string') ? r.data : (r.data == null ? '' : JSON.stringify(r.data));
      return {status: r.status, body: data, headers: r.headers || {}, ok: r.status >= 200 && r.status < 400};
    }
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeout);
    try {
      const r = await fetch(url, {method, headers, signal: ac.signal, body: method === 'POST' ? (opts.body || '') : undefined});
      const body = method === 'HEAD' ? '' : await r.text();
      return {status: r.status, body, headers: Object.fromEntries(r.headers.entries()), ok: r.ok};
    } finally { clearTimeout(t); }
  }

  function cgiUrl(ip, params){
    const q = Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
    return 'http://' + ip + CGI + '?' + q;
  }

  function cgi(ip, params, opts){
    return enqueue(async () => {
      const url = cgiUrl(ip || state.ip, params);
      state.lastCgi = url;
      const r = await rawGet(url, opts);
      return Object.assign({url}, r);
    });
  }

  function parseProps(text){
    const out = {};
    String(text || '').replace(/\r/g, '').split(/[\n\s]+/).forEach(tok => {
      const i = tok.indexOf('=');
      if (i <= 0) return;
      const k = tok.slice(0, i);
      if (!/^[A-Za-z][A-Za-z0-9._*\-]*$/.test(k)) return;
      out[k] = tok.slice(i + 1);
    });
    return out;
  }

  function isOk(body){
    return /^0\s*\n?\s*OK/i.test(String(body || '').trim()) || /\b0\s+OK\b/.test(String(body || '')) || /Camera\.[A-Za-z]/.test(String(body || ''));
  }

  function parseDir(xml){
    const files = [];
    const re = /<file>\s*<name>([^<]+)<\/name>\s*<format>([^<]*)<\/format>\s*<size>([^<]*)<\/size>\s*<attr>([^<]*)<\/attr>\s*<time>([^<]*)<\/time>\s*<\/file>/gi;
    let m;
    const text = String(xml || '');
    while ((m = re.exec(text))) {
      const path = m[1].trim();
      files.push({
        path,
        name: path.split('/').pop(),
        format: m[2].trim(),
        size: parseInt(m[3], 10) || 0,
        attr: m[4].trim(),
        time: m[5].trim()
      });
    }
    const amt = /<amount>(\d+)<\/amount>/i.exec(text);
    return {files, amount: amt ? parseInt(amt[1], 10) : files.length, raw: text};
  }

  function channelOf(path){
    const m = /\/(CH[1-4])\//i.exec(path || '') || /^(CH[1-4])-/i.exec((path || '').split('/').pop() || '');
    if (!m) return '';
    const id = m[1].toUpperCase();
    const map = {CH1:'front', CH2:'rear', CH3:'cabin', CH4:'side'};
    return map[id] || id;
  }

  function folderType(folder, path){
    const f = String(folder || path || '').toLowerCase();
    if (/photo|\.jpe?g$/i.test(f)) return 'photo';
    if (/event|emr|lock|sos|park/i.test(f)) return 'event';
    return 'loop';
  }

  function candidateUrls(ip, path){
    const p = String(path || '');
    const noMnt = p.replace(/^\/mnt\/mmc/, '') || p;
    const noLead = p.replace(/^\//, '');
    return [
      'http://' + ip + (p.startsWith('/') ? p : '/' + p),
      'http://' + ip + (noMnt.startsWith('/') ? noMnt : '/' + noMnt),
      'http://' + ip + '/SD' + (noMnt.startsWith('/') ? noMnt : '/' + noMnt),
      'http://' + ip + '/thumb/' + noLead
    ];
  }

  async function probeDownload(ip, path){
    const urls = candidateUrls(ip, path);
    const results = [];
    for (const url of urls) {
      try {
        const r = await rawGet(url, {method: 'GET', timeout: 5000, headers: {Range: 'bytes=0-1'}});
        const hit = r.status === 200 || r.status === 206;
        results.push({url, status: r.status, ok: hit});
        if (hit) {
          state.downloadForm = url;
          return {ok: true, url, results};
        }
      } catch (e) {
        results.push({url, status: 0, ok: false, error: String(e.message || e)});
      }
    }
    return {ok: false, url: '', results};
  }

  function downloadUrl(ip, path){
    if (state.downloadForm && path) {
      // Rebuild using the form that worked, swapping the path tail
      const forms = candidateUrls(ip, path);
      const hit = forms.find(u => {
        if (!state.downloadForm) return false;
        const a = state.downloadForm.split(ip)[1] || '';
        const b = u.split(ip)[1] || '';
        // same prefix style
        return (a.startsWith('/mnt/mmc') && b.startsWith('/mnt/mmc'))
          || (a.startsWith('/SD') && b.startsWith('/SD'))
          || (a.startsWith('/thumb/') && b.startsWith('/thumb/'))
          || (!a.startsWith('/mnt/mmc') && !a.startsWith('/SD') && !a.startsWith('/thumb/') && !b.startsWith('/mnt/mmc') && !b.startsWith('/SD') && !b.startsWith('/thumb/'));
      });
      if (hit) return hit;
    }
    return candidateUrls(ip, path)[0];
  }

  async function getProps(ip, property){
    const r = await cgi(ip, {action: 'get', property: property || '*'});
    const props = parseProps(r.body);
    if (property === '*' || !property || property === 'Camera.Menu.*') {
      Object.assign(state.props, props);
    } else {
      Object.assign(state.props, props);
    }
    return {ok: r.ok && (isOk(r.body) || Object.keys(props).length > 0), props, body: r.body, status: r.status, url: r.url};
  }

  async function setProp(ip, property, value){
    const r = await cgi(ip, {action: 'set', property, value});
    const ok = r.ok && (isOk(r.body) || /OK/i.test(r.body || '')) && !/701|Illegal|error|fail/i.test(r.body || '');
    const entry = {cmd: 'set', property, value, ok, status: r.status, body: String(r.body || '').replace(/\s+/g, ' ').slice(0, 240)};
    state.commandLog.push(entry);
    return Object.assign({url: r.url}, entry);
  }

  async function listFolder(ip, folder, from, count){
    from = from || 0;
    count = count || 20;
    const r = await cgi(ip, {action: 'dir', property: folder, format: 'all', count: String(count), from: String(from)});
    const parsed = parseDir(r.body);
    state.dir[folder] = parsed;
    return Object.assign({ok: r.ok && (parsed.files.length > 0 || /<\w+>/.test(r.body || '')), folder, status: r.status}, parsed);
  }

  async function listAll(ip, pageSize){
    const out = [];
    const counts = {};
    for (const folder of DIR_FOLDERS) {
      let from = 0, total = 0, got = 0;
      const size = pageSize || 30;
      // page until a short page or amount reached
      for (let page = 0; page < 30; page++) {
        const r = await listFolder(ip, folder, from, size);
        if (!r.ok && r.files.length === 0) break;
        r.files.forEach(f => {
          if (/^\./.test(f.name) || /\.sstar/i.test(f.name)) return;
          out.push(Object.assign({}, f, {
            folder,
            type: folderType(folder, f.path),
            channel: channelOf(f.path),
            url: downloadUrl(ip, f.path)
          }));
        });
        got += r.files.length;
        total = r.amount || got;
        if (r.files.length < size || got >= total) break;
        from += size;
      }
      counts[folder] = total;
    }
    return {files: out, counts};
  }

  function parseStorage(props){
    props = props || state.props;
    const totalStr = props['Camera.Menu.CardInfo.LifeTimeTotal'] || props['Camera.Record.Total'] || '';
    const freeStr = props['Camera.Menu.CardInfo.RemainLifeTime'] || props['Camera.Record.Remaining'] || props['Camera.Record.Available'] || '';
    const parseG = s => {
      if (s == null || s === '') return null;
      const m = String(s).replace(/,/g, '').match(/([\d.]+)\s*(G|M|K|T)?/i);
      if (!m) return null;
      let n = parseFloat(m[1]);
      const u = (m[2] || 'G').toUpperCase();
      if (u === 'M') n /= 1024;
      if (u === 'K') n /= 1024 * 1024;
      if (u === 'T') n *= 1024;
      return n;
    };
    const total = parseG(totalStr);
    const free = parseG(freeStr);
    const sd0 = props['Camera.Menu.SD0'] || props['Camera.Menu.SD'] || '';
    return {total, free, used: (total != null && free != null) ? Math.max(0, total - free) : null, rawTotal: totalStr, rawFree: freeStr, sd0, source: (total != null || free != null) ? 'CardInfo' : null};
  }

  function timeSettingsValue(d){
    d = d || new Date();
    const z = n => String(n).padStart(2, '0');
    // Phone-local time (box/phone zone). David lives in America/Detroit; the phone clock is the source of truth.
    return d.getFullYear() + '$' + z(d.getMonth() + 1) + '$' + z(d.getDate()) + '$' + z(d.getHours()) + '$' + z(d.getMinutes()) + '$' + z(d.getSeconds());
  }

  async function syncClock(ip, date){
    return setProp(ip, 'TimeSettings', timeSettingsValue(date));
  }

  async function record(ip, on){
    const tries = on
      ? [{property: 'Video', value: 'recordon'}, {property: 'Video', value: 'record'}]
      : [{property: 'Video', value: 'recordoff'}, {property: 'Video', value: 'record'}];
    const results = [];
    for (const t of tries) {
      const r = await setProp(ip, t.property, t.value);
      results.push(r);
      if (r.ok) return {ok: true, results};
    }
    return {ok: false, results};
  }

  async function snapshot(ip){
    return setProp(ip, 'Video', 'capture');
  }

  async function lockClip(ip){
    const tries = [
      {property: 'Video', value: 'lock'},
      {property: 'Camera.Menu.EmerRec', value: 'ON'},
      {property: 'EmerRecord', value: 'ON'},
      {property: 'Video', value: 'emr'}
    ];
    const results = [];
    for (const t of tries) {
      const r = await setProp(ip, t.property, t.value);
      results.push(r);
      if (r.ok) return {ok: true, results};
    }
    return {ok: false, results};
  }

  async function switchChannel(ip, name, map){
    map = map || CHAN_DEFAULTS[name] || CHAN_DEFAULTS.front;
    const results = [];
    // 1) Camid values
    for (const v of (map.camids || [])) {
      const r = await setProp(ip, 'Camera.Preview.Source.1.Camid', v);
      results.push(r);
      if (r.ok) return {ok: true, method: 'Camid=' + v, results};
    }
    // 2) RTSP.av index
    for (const v of (map.avs || [])) {
      const r = await setProp(ip, 'Camera.Preview.RTSP.av', v);
      results.push(r);
      if (r.ok) return {ok: true, method: 'RTSP.av=' + v, results};
    }
    return {ok: false, method: '', results};
  }

  function streamFor(ip, name, map, discovered){
    map = map || CHAN_DEFAULTS[name] || CHAN_DEFAULTS.front;
    if (discovered && discovered[name]) return discovered[name];
    const av = (map.avs && map.avs[0]) || '4';
    return 'rtsp://' + ip + ':554/liveRTSP/av' + av;
  }

  async function passiveAudit(ip, helpers){
    const report = {props: {}, folderCounts: {}, download: null, status: {}, card: {}, notes: []};
    try {
      const all = await getProps(ip, '*');
      report.props = all.props;
      report.getAll = {ok: all.ok, status: all.status, keys: Object.keys(all.props).length};
    } catch (e) { report.notes.push('property=* failed: ' + (e.message || e)); }
    for (const prop of ['Camera.Menu.CardInfo.*', 'Camera.Preview.MJPEG.status.*', 'Camera.Preview.Source.*', 'Camera.Battery', 'Camera.Menu.SD0', 'Camera.Record.*']) {
      try {
        const r = await getProps(ip, prop);
        Object.assign(report.props, r.props);
      } catch (e) {}
    }
    report.card = parseStorage(report.props);
    try {
      const st = await getProps(ip, 'Camera.Preview.MJPEG.status.*');
      report.status = st.props;
    } catch (e) {}
    for (const folder of DIR_FOLDERS) {
      try {
        const r = await listFolder(ip, folder, 0, 8);
        report.folderCounts[folder] = {ok: r.ok, amount: r.amount, sample: r.files.slice(0, 3).map(f => f.path + ' (' + f.size + ')')};
        if (!report.download && r.files.length) {
          const media = r.files.find(f => !/^\./.test(f.name) && !/\.sstar/i.test(f.name)) || r.files[0];
          report.download = await probeDownload(ip, media.path);
        }
      } catch (e) {
        report.folderCounts[folder] = {ok: false, error: String(e.message || e)};
      }
    }
    return report;
  }

  function looksLike(body){
    return /Camera\.Menu\./.test(body || '') || /<Normal>|<Event>|<Photo>/.test(body || '');
  }

  root.GD340 = {
    CGI, DIR_FOLDERS, RTSP_PATHS, SAFE_SET, CHAN_DEFAULTS, state,
    cgi, cgiUrl, rawGet, parseProps, parseDir, parseStorage, isOk, looksLike,
    getProps, setProp, listFolder, listAll, probeDownload, candidateUrls, downloadUrl,
    channelOf, folderType, syncClock, timeSettingsValue, record, snapshot, lockClip,
    switchChannel, streamFor, passiveAudit
  };
})(typeof window !== 'undefined' ? window : globalThis);
