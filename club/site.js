// 홈페이지 화면(site.html)을 앱 안에 보여 주고 자료를 넘긴다. 대진표는 REST로 읽고 쓴다.
var Site = (function () {
  var BR_URL = 'https://firestore.googleapis.com/v1/projects/' + CONFIG.projectId + '/databases/(default)/documents/brackets';
  var frame = null, loaded = false, json = '', brackets = [], version = 0, sent = '', page = '';

  // Firestore의 값 표기 <-> 보통 값
  function read(v) {
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('stringValue' in v) return v.stringValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(read);
    if ('mapValue' in v) { var o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = read(f[k]); }); return o; }
    return null;
  }
  function write(x) {
    if (typeof x === 'number') return { integerValue: String(Math.round(x)) };
    if (typeof x === 'string') return { stringValue: x };
    if (Array.isArray(x)) return { arrayValue: { values: x.map(write) } };
    var f = {}; Object.keys(x).forEach(function (k) { f[k] = write(x[k]); });
    return { mapValue: { fields: f } };
  }
  // 대진표는 누구나 만들 수 있게 열려 있어, 값의 모양을 확인하고 쓴다
  function clean(b) {
    function n(v) { return Number(v) || 0; }
    function map(o, f) { var r = {}; Object.keys(o || {}).forEach(function (k) { if (/^\d-\d$/.test(k)) r[k] = f(o[k]); }); return r; }
    if (!b || !Array.isArray(b.slots) || !Array.isArray(b.seeds)) return null;
    return { id: n(b.id), name: String(b.name || ''), date: /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : '', fmt: n(b.fmt), at: n(b.at),
      slots: b.slots.map(n), seeds: b.seeds.map(n), res: map(b.res, n), sc: map(b.sc, String), mids: map(b.mids, n) };
  }
  async function loadBrackets() {
    try {
      var r = await fetch(BR_URL + '?pageSize=300', { cache: 'no-store' });
      if (!r.ok) return;
      brackets = ((await r.json()).documents || []).map(function (d) { return clean(read({ mapValue: { fields: d.fields } })); }).filter(Boolean);
      version++; sync();
    } catch (e) {}
  }
  function canMake() { var u = Auth.user(); return !!u && (u.role === 'manager' || u.role === 'treasurer' || u.role === 'admin'); }
  function send(m) { frame.contentWindow.postMessage(m, '*'); }
  function sync() {
    if (!loaded || !page) return;
    var key = version + ':' + json.length + ':' + canMake();
    if (json && key !== sent) { sent = key; send({ type: 'data', json: json, brackets: brackets, canMake: canMake(), page: page }); }
    else send({ type: 'page', page: page });
  }
  async function add(b) {
    var doc = clean(b);
    try {
      if (!canMake() || !doc) throw new Error();
      var r = await Auth.api('brackets?documentId=' + doc.id, 'POST', { fields: write(doc).mapValue.fields });
      if (!r.ok) throw new Error();
      brackets.push(doc);
    } catch (e) { send({ type: 'failed', id: b.id, text: '대진표를 저장하지 못했습니다. 연결을 확인해 주세요.' }); }
  }
  addEventListener('message', function (e) {
    if (!frame || e.source !== frame.contentWindow) return;
    var m = e.data;
    if (m.type === 'ready') { loaded = true; sent = ''; sync(); }
    if (m.type === 'bracket') add(m.bracket);
  });

  // 위 제목줄과 아래 메뉴 사이를 채우고, 스크롤은 틀 안에서 한다
  function place() {
    var el = document.getElementById('site');
    if (el.hidden) return;
    var top = document.querySelector('header').offsetHeight;
    el.style.top = top + 'px';
    el.style.height = (document.getElementById('nav').getBoundingClientRect().top - top) + 'px';
  }
  addEventListener('resize', place);

  return {
    data: function (text) { json = text; version++; sync(); },
    shift: function (y, smooth) { if (loaded && page) send({ type: 'shift', y: y, smooth: smooth }); },
    reload: function () { if (loaded) send({ type: 'reload' }); loadBrackets(); },
    // name이 비면 숨긴다
    show: function (name) {
      var was = page;
      page = name;
      if (name && !frame) {
        frame = document.getElementById('site');
        frame.src = 'site.html';
        loadBrackets();
      } else if (name && name !== was && name === 'trn') loadBrackets();
      var el = document.getElementById('site');
      el.hidden = !name;
      if (name) place();
      if (name) sync();
    }
  };
})();
