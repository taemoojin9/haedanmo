// 홈페이지 화면(site.html)을 앱 안에 보여 주고 자료를 넘긴다. 대진표는 REST로 읽고 쓴다.
var Site = (function () {
  var BR_URL = 'https://firestore.googleapis.com/v1/projects/' + CONFIG.projectId + '/databases/(default)/documents/brackets';
  var frame = null, loaded = false, json = '', brackets = [], times = {}, version = 0, sent = '', page = '';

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
    var r = { id: n(b.id), name: String(b.name || ''), date: /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : '', fmt: n(b.fmt), at: n(b.at),
      slots: b.slots.map(n), seeds: b.seeds.map(n), res: map(b.res, n), sc: map(b.sc, String), mids: map(b.mids, n) };
    if (n(b.lock)) r.lock = 1;   // 추첨 잠금. 잠기지 않았으면 칸을 두지 않는다(만들 때 서버 규칙이 모르는 칸을 막는다)
    return r;
  }
  async function loadBrackets() {
    try {
      var r = await fetch(BR_URL + '?pageSize=300', { cache: 'no-store' });
      if (!r.ok) return;
      var docs = (await r.json()).documents || [];
      if (saving) return;   // 저장 중에 읽은 것은 이미 옛것이다
      times = {};
      brackets = docs.map(function (d) {
        var b = clean(read({ mapValue: { fields: d.fields } }));
        if (b) times[b.id] = d.updateTime;
        return b;
      }).filter(Boolean);
      version++; sync();
    } catch (e) {}
  }
  function canMake() { var u = Auth.user(); return !!u && (u.role === 'manager' || u.role === 'treasurer' || u.role === 'admin'); }
  function canDrop() { var u = Auth.user(); return !!u && u.role === 'admin'; }
  function send(m) { frame.contentWindow.postMessage(m, '*'); }
  function sync() {
    if (!loaded || !page) return;
    var key = version + ':' + json.length + ':' + canMake() + canDrop();
    if (json && key !== sent && !saving) { sent = key; send({ type: 'data', json: json, brackets: brackets, canMake: canMake(), canDrop: canDrop(), page: page }); }
    else send({ type: 'page', page: page });
  }
  async function add(b, guests) {
    var doc = clean(b);
    try {
      if (!canMake() || !doc) throw new Error();
      if (Array.isArray(guests) && guests.length) await addGuests(doc, guests);
      var r = await Auth.api('brackets?documentId=' + doc.id, 'POST', { fields: write(doc).mapValue.fields });
      if (!r.ok) throw new Error();
      times[doc.id] = (await r.json()).updateTime;
      brackets.push(doc);
      if (guests && guests.length) { version++; sync(); }   // 명단이 바뀌어 화면에 새 번호로 다시 넘긴다
    } catch (e) { send({ type: 'failed', id: b.id, text: '대진표를 저장하지 못했습니다. 연결을 확인해 주세요.' }); }
  }
  // 대진표를 만들며 적은 새 게스트를 명단에 넣고, 대진표 자리의 임시 번호를 명단 번호로 바꾼다.
  // 그사이 같은 이름이 명단에 들어왔으면 그 사람으로 한다
  async function addGuests(doc, guests) {
    var map = {};
    await changeRoster(function () {
      guests.forEach(function (g) {
        var n = dn(String(g.name || '')), grade = /^[SABC]$/.test(g.grade) ? g.grade : 'B', tmp = Number(g.id) || 0;
        if (!n || !tmp || doc.slots.indexOf(tmp) < 0) return;
        var ex = S.players.filter(function (p) { return dn(p.name) === n; })[0];
        if (!ex) { ex = { id: S.nid++, name: n, grade: grade, guest: true }; S.players.push(ex); }
        map[tmp] = ex.id;
      });
    });
    doc.slots = doc.slots.map(function (id) { return map[id] || id; });
    doc.seeds = doc.seeds.map(function (id) { return map[id] || id; });
  }
  // 한 가지만 고친다. slots: 다시 추첨(경기 결과가 있으면 서버 규칙이 막는다), name: 이름 바꾸기, lock: 추첨 잠금(둘은 관리자만, 서버 규칙도 같다)
  function patch(m, field) {
    var b = clean(m.bracket);
    if (!b || !(field === 'slots' ? canMake() : canDrop())) return;
    if (field === 'name' && !(b.name = b.name.trim().slice(0, 60))) return;
    var change = {}; change[field] = field === 'lock' ? (b.lock ? 1 : 0) : b[field];
    saving++;
    document.getElementById('status').textContent = '저장 중…';
    work = work.then(async function () {
      var bad = false;
      try {
        if (!times[b.id] || (field === 'slots' && brackets.some(function (x) { return x.id === b.id && x.lock; }))) throw new Error();
        var r = await Auth.api('brackets/' + b.id + '?updateMask.fieldPaths=' + field + '&currentDocument.updateTime=' + encodeURIComponent(times[b.id]), 'PATCH', { fields: write(change).mapValue.fields });
        if (!r.ok) throw new Error();
        times[b.id] = (await r.json()).updateTime;
        brackets = brackets.map(function (x) { return x.id === b.id ? Object.assign({}, x, change) : x; });
      } catch (e) { bad = stale = true; }
      saving--;
      if (!saving) document.getElementById('status').textContent = '';
      if (bad) send({ type: field === 'name' ? 'renameFailed' : 'moveFailed', id: b.id, text: (field === 'name' ? '이름을 ' : '') + '저장하지 못했습니다. 다시 해 주세요.' });
      if (saving) return;
      version++; sync();
      if (stale) { stale = false; loadBrackets(); }
    });
  }
  // 스코어 입력. 차례로 저장하고, 저장하는 사이에 또 넣으면 마지막 것만 저장한다
  var edits = {}, work = Promise.resolve(), saving = 0, stale = false;
  function score(m) {
    var b = clean(m.bracket);
    if (!canMake() || !b || !Array.isArray(m.matches) || !Array.isArray(m.adj)) return;
    edits[b.id] = { b: b, matches: m.matches, adj: m.adj };
    saving++;
    document.getElementById('status').textContent = '저장 중…';
    work = work.then(function () { return store(b.id); }).then(function () { return ''; }, function (e) { delete edits[b.id]; return e.message; }).then(function (text) {
      saving--;
      if (text) stale = true;
      if (!saving || text) document.getElementById('status').textContent = text;
      if (saving) return;
      version++; sync();
      if (stale) { stale = false; loadBrackets(); }   // 저장된 것으로 되돌린다
    });
  }
  async function store(id) {
    var edit = edits[id];
    if (!edit) return;
    delete edits[id];
    var b = edit.b, fail = '저장하지 못했습니다. 다시 넣어 주세요.', r;
    try { r = await Auth.api('brackets/' + id); } catch (e) { throw new Error(fail); }
    if (!r.ok) throw new Error(fail);
    // 홈페이지 등에서 그사이 바뀌었으면 덮어쓰지 않는다
    if ((await r.json()).updateTime !== times[id]) throw new Error('다른 곳에서 바뀌어 다시 불러왔습니다.');
    try {
      await changeRoster(function () { merge(b, edit.matches); award(b, edit.adj); });
      r = await Auth.api('brackets/' + id + '?updateMask.fieldPaths=res&updateMask.fieldPaths=sc&updateMask.fieldPaths=mids&currentDocument.updateTime=' + encodeURIComponent(times[id]), 'PATCH', { fields: write(b).mapValue.fields });
      if (!r.ok) throw new Error();
      times[id] = (await r.json()).updateTime;
    } catch (e) { throw new Error(fail); }
    brackets = brackets.map(function (x) { return x.id === id ? b : x; });
  }
  // 이 대진표의 경기만 맞춘다. 번호는 서버의 것을 쓴다(그사이 다른 경기가 들어왔을 수 있다)
  function merge(b, list) {
    var left = {};
    list.forEach(function (m) { if (/^\d-\d$/.test(m.bk)) left[m.bk] = m; });
    b.mids = {};
    S.matches = S.matches.filter(function (m) {
      if (m.br !== b.id) return true;
      var now = left[m.bk];
      if (!now) return false;
      delete left[m.bk];
      var no = m.id;
      Object.assign(m, now, { id: no });
      b.mids[m.bk] = no;
      return true;
    });
    Object.keys(left).sort().forEach(function (k) {
      var m = Object.assign({}, left[k], { id: S.nid++, br: b.id });
      S.matches.push(m);
      b.mids[k] = m.id;
    });
  }
  // 우승·준우승·패자조 우승 점수도 이 대진표의 것만 맞춘다
  function award(b, list) {
    S.adj = S.adj.filter(function (a) { return a.br !== b.id; });
    list.forEach(function (a) { if (/^(win|run|los)$/.test(a.bk)) S.adj.push(Object.assign({}, a, { id: S.nid++, br: b.id })); });
  }
  // 대진표와 거기서 나온 경기 기록·입상 점수를 함께 지운다. 관리자만 되고, 권한은 서버가 다시 확인한다
  async function drop(id) {
    delete edits[id];
    await work;
    var ok = false;
    try {
      if (!canDrop() || typeof id !== 'number') throw new Error();
      await changeRoster(function () { S.matches = S.matches.filter(function (m) { return m.br !== id; }); S.adj = S.adj.filter(function (a) { return a.br !== id; }); });
      var r = await Auth.api('brackets/' + id, 'DELETE');
      if (!r.ok) throw new Error();
      brackets = brackets.filter(function (b) { return b.id !== id; });
      version++; ok = true;
    } catch (e) {}
    sync();
    send({ type: 'dropped', ok: ok, text: ok ? '삭제했습니다.' : '대진표를 삭제하지 못했습니다. 다시 해 주세요.' });
  }
  addEventListener('message', function (e) {
    if (!frame || e.source !== frame.contentWindow) return;
    var m = e.data;
    if (m.type === 'ready') { loaded = true; sent = ''; sync(); }
    if (m.type === 'bracket') work = work.then(function () { return add(m.bracket, m.guests); });
    if (m.type === 'redraw') patch(m, 'slots');
    if (m.type === 'rename') patch(m, 'name');
    if (m.type === 'lock') patch(m, 'lock');
    if (m.type === 'score') score(m);
    if (m.type === 'dropBracket') drop(m.id);
    if (m.type === 'image') showShot(m.url);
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
