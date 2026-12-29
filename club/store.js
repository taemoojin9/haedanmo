// 회비·장부 저장. 원본은 공유 저장소(club/ledger)이고 기기에는 사본을 둔다.
// 잔액 같은 실제 금액은 코드에 넣지 않는다(이 코드는 공개 홈페이지에도 올라간다).
var Store = (function () {
  var KEY = 'haedanmo-club-v1';
  // 월 3만원, 연납 33만원. start: 모임통장의 시작 잔액(그 날까지의 거래는 이미 포함).
  var data = { dues: 30000, annual: 330000, start: { date: '', amount: 0 }, carry: {}, paid: {}, entries: [], nid: 1, seen: {} };
  var initial = JSON.stringify(data);
  try { var saved = JSON.parse(localStorage.getItem(KEY)); if (saved) { saved.dues = saved.dues || data.dues; data = Object.assign(data, saved); } } catch (e) {}

  var DOC = 'club/ledger', SYNCED = KEY + '-synced';
  var cloud = null;      // { version } : 공유 저장소와 연결됨
  var queue = Promise.resolve(), listener = function () {};

  function keep() { localStorage.setItem(KEY, JSON.stringify(data)); }
  function save() { keep(); if (cloud && cloud.write) push(); }

  async function pull() {
    var r = await Auth.api(DOC);
    if (r.status === 404) return false;
    if (!r.ok) throw new Error(r.status);
    var d = await r.json();
    data = Object.assign(JSON.parse(initial), JSON.parse(d.fields.json.stringValue));
    cloud.version = d.updateTime;
    keep();
    localStorage.setItem(SYNCED, '1');
    return true;
  }
  // 다른 사람이 먼저 바꿨으면 덮어쓰지 않고 다시 불러온다
  function push() {
    var body = { fields: { json: { stringValue: JSON.stringify(data) } } };
    queue = queue.then(async function () {
      if (!cloud) return;
      listener('저장 중…');
      var guard = cloud.version ? '?currentDocument.updateTime=' + encodeURIComponent(cloud.version) : '?currentDocument.exists=false';
      var r = await Auth.api(DOC + guard, 'PATCH', body);
      if (r.ok) { cloud.version = (await r.json()).updateTime; localStorage.setItem(SYNCED, '1'); listener('저장됨'); return; }
      if (r.status === 403) throw new Error('403');
      await pull();
      listener('다른 곳에서 먼저 바뀌어 다시 불러왔습니다. 방금 입력은 다시 해 주세요.');
    }).catch(function () { listener('저장하지 못했습니다. 연결을 확인해 주세요.'); });
  }

  // paid[YYYY-MM][선수id] = { amount, date }
  // 심사용 계정에 보여 주는 가상 자료. 이름·금액 모두 지어낸 것이고 저장하지 않는다
  var demo = false;
  var DEMO_PLAYERS = ['가상회원 가', '가상회원 나', '가상회원 다', '가상회원 라', '가상회원 마', '가상회원 바', '가상회원 사', '가상회원 아']
    .map(function (name, i) { return { id: 900001 + i, name: name, grade: 'SAABBBCC'.charAt(i) }; });
  function demoData() {
    var d = JSON.parse(initial), paid = {};
    d.start = { date: '2026-01-01', amount: 500000 };
    d.officers = { 900001: '회장' };
    [900002, 900003, 900004, 900005, 900006].forEach(function (id, i) { paid[id] = { amount: 30000, date: '2026-12-' + (20 + i) }; });
    paid[900001] = { amount: 20000, date: '2026-12-20' };
    d.paid[duesStart()] = paid;   // 회비 화면이 처음 여는 달
    d.entries = [
      { id: 1, type: 'in', cat: '찬조', amount: 100000, date: '2026-12-05', memo: '예시 찬조' },
      { id: 2, type: 'out', cat: '코트·공', amount: 48000, date: '2026-12-10', memo: '예시 테니스공 구입' },
      { id: 3, type: 'out', cat: '월례대회 상금', amount: 60000, date: '2026-12-13', memo: '예시 월례대회 상금' },
      { id: 4, type: 'out', cat: '회식', amount: 152000, date: '2026-12-13', memo: '예시 회식' }
    ];
    return d;
  }

  return {
    onStatus: function (f) { listener = f; },
    // 심사용 계정: 공유 저장소를 부르지 않고 가상 자료를 쓴다
    connectDemo: function () { this.disconnect(); demo = true; data = demoData(); cloud = { version: '', write: false }; },
    demoPlayers: function () { return demo ? DEMO_PLAYERS : null; },
    // 승인된 회원은 읽고, 총무·관리자는 쓴다. 저장소가 비어 있으면 그 기기의 자료로 시작한다
    connect: async function (write) {
      cloud = { version: '', write: write };
      try {
        await queue;
        if (!(await pull()) && write) push();
      } catch (e) { cloud = null; throw e; }
    },
    // 로그아웃: 공유 자료는 기기에 남기지 않는다
    disconnect: function () {
      cloud = null;
      if (demo) { demo = false; data = JSON.parse(initial); }
      if (localStorage.getItem(SYNCED)) { localStorage.removeItem(SYNCED); localStorage.removeItem(KEY); data = JSON.parse(initial); }
    },
    ready: function () { return !!cloud; },
    data: function () { return data; },
    setDues: function (v, annual, officer) { data.dues = v; data.annual = annual; data.officerDues = officer; save(); },
    // 임원은 연납 할인이 없다 (연납 = 월 회비 × 12)
    officerDues: function () { return data.officerDues || 20000; },
    isOfficer: function (id) { return !!(data.officers && data.officers[id]); },
    officerTitle: function (id) { var t = data.officers && data.officers[id]; return typeof t === 'string' ? t : '임원'; },
    toggleOfficer: function (id) {
      var o = data.officers = data.officers || {};
      if (o[id]) delete o[id]; else o[id] = 1;
      save();
    },
    duesOf: function (id) { return this.isOfficer(id) ? this.officerDues() : data.dues; },
    annualOf: function (id) { return this.isOfficer(id) ? this.officerDues() * 12 : data.annual; },
    // 그 해 연납으로 낸 금액 (장부에는 입금일에 한 줄로 들어 있다)
    annualPaid: function (year, id) {
      return data.entries.reduce(function (s, e) { return +e.annual === year && +e.member === +id ? s + e.amount : s; }, 0);
    },
    setCarry: function (year, v) { data.carry[year] = v; save(); },
    payMonth: function (month, id, amount, date, memo, note) {
      var m = data.paid[month] = data.paid[month] || {};
      m[id] = { amount: amount, date: date, memo: memo, note: note };
      save();
    },
    togglePaid: function (month, id, date) {
      var m = data.paid[month] = data.paid[month] || {};
      if (m[id]) { delete data.seen[m[id].key]; delete m[id]; } else m[id] = { amount: this.duesOf(id), date: date };
      save();
    },
    add: function (e) { e.id = data.nid++; data.entries.push(e); save(); },
    remove: function (id) {
      data.entries.forEach(function (e) {
        if (e.id !== id) return;
        delete data.seen[e.key];
        if (e.annual) Object.keys(data.paid).forEach(function (m) {   // 연납을 지우면 12달 체크도 푼다
          if (m.slice(0, 4) === String(e.annual) && data.paid[m][e.member] && data.paid[m][e.member].annual) delete data.paid[m][e.member];
        });
      }); data.entries = data.entries.filter(function (e) { return e.id !== id; }); save(); },

    seen: function (key) { return !!data.seen[key]; },
    // 캡처에서 읽은 거래를 저장한다. 회비는 납부 표시로, 나머지는 장부 줄로.
    importRow: function (key, row) {
      if (data.seen[key]) return;
      data.seen[key] = 1;
      if (row.member && row.annual) {
        for (var i = 1; i <= 12; i++) {
          var k = row.annual + '-' + String(i).padStart(2, '0'), pm = data.paid[k] = data.paid[k] || {};
          if (!pm[row.member]) pm[row.member] = { amount: 0, date: row.date, annual: true };
        }
        this.add({ type: 'in', cat: '회비', amount: row.amount, date: row.date, memo: row.annual + '년 연납 ' + row.memo, note: row.note, key: key, annual: row.annual, member: row.member });
        return;
      }
      if (row.member) {
        var month = row.date.slice(0, 7), m = data.paid[month] = data.paid[month] || {};
        if (!m[row.member]) { m[row.member] = { amount: row.amount, date: row.date, key: key }; save(); return; }
      }
      this.add({ type: row.type, cat: row.cat, amount: row.amount, date: row.date, memo: row.memo, key: key });
    },

    // 이월금: 직접 넣은 값이 있으면 그 값, 없으면 지난해 잔액
    carryOf: function (year) {
      if (data.carry[year] !== undefined) return data.carry[year];
      if (year === +data.start.date.slice(0, 4)) return data.start.amount;
      var years = this.years().filter(function (y) { return y < year; });
      if (!years.length) return 0;
      var t = this.totals(years[years.length - 1]);
      return t.balance;
    },
    years: function () {
      var set = {};
      Object.keys(data.carry).forEach(function (y) { set[y] = 1; });
      if (data.start.date) set[data.start.date.slice(0, 4)] = 1;
      Object.keys(data.paid).forEach(function (m) { Object.keys(data.paid[m]).forEach(function (id) { if (data.paid[m][id].amount) set[data.paid[m][id].date.slice(0, 4)] = 1; }); });
      data.entries.forEach(function (e) { set[e.date.slice(0, 4)] = 1; });
      return Object.keys(set).map(Number).sort();
    },
    ledger: function (year) {
      var list = data.entries.filter(function (e) { return +e.date.slice(0, 4) === year; });
      // 회비는 납부 표시에서 돈이 들어온 달마다 한 줄로 만든다
      var byMonth = {};
      Object.keys(data.paid).forEach(function (m) {
        Object.keys(data.paid[m]).forEach(function (id) {
          var p = data.paid[m][id];
          if (!p.amount || +p.date.slice(0, 4) !== year) return;
          var g = byMonth[p.date.slice(0, 7)] = byMonth[p.date.slice(0, 7)] || { n: 0, sum: 0, date: '' };
          g.n++; g.sum += p.amount; if (p.date > g.date) g.date = p.date;
        });
      });
      Object.keys(byMonth).forEach(function (m) {
        var g = byMonth[m];
        list.push({ auto: true, type: 'in', cat: '회비', memo: +m.slice(5) + '월 입금 ' + g.n + '건', amount: g.sum, date: g.date });
      });
      return list.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.id || 0) - (a.id || 0); });
    },
    totals: function (year) {
      var inc = 0, out = 0;
      this.ledger(year).forEach(function (e) { if (e.type === 'in') inc += e.amount; else out += e.amount; });
      var carry = this.carryOf(year);
      return { carry: carry, inc: inc, out: out, balance: carry + inc - out };
    }
  };
})();
