var VERSION = window.APP_VERSION || '해단모 클럽 1.0 (1) · 2026.12.28 빌드';
var RANK_URL = 'https://firestore.googleapis.com/v1/projects/haedanmo/databases/(default)/documents/app/state';
var CACHE = 'haedanmo-rank-cache';

// 화면 하나하나
var TITLES = { rank: '랭킹', log: '기록', per: '개인기록', h2h: '상대전적', sihap: '시합날', trn: '대진표', award: '입상', member: '회원', rule: '규정', dues: '회비', book: '장부' };
// 홈페이지 코드를 그대로 보여 주는 화면
var SITE_PAGES = { log: 1, per: 1, h2h: 1, sihap: 1, trn: 1, award: 1, rule: 1 };
// 아래 메뉴는 다섯 묶음. 묶음 안의 화면은 위에서 고른다
var TABS = [
  ['랭킹', ['rank'], '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8"/>'],
  ['기록', ['log', 'per', 'h2h'], '<path d="M5 6h14M5 12h14M5 18h9"/>'],
  ['대회', ['sihap', 'trn', 'award'], '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>'],
  ['클럽', ['member', 'rule'], '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6"/>'],
  ['회계', ['dues', 'book'], '<path d="M5 4h13a1 1 0 0 1 1 1v15H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6"/>']
];
var lastPage = {};
function groupOf(page) { return TABS.filter(function (t) { return t[1].indexOf(page) >= 0; })[0]; }
var CATS = { in: ['찬조', '입회비', '게스트비', '기타'], out: ['회식', '월례대회 상금', '코트·공', '비품', '기타'] };

// 홈페이지(club/)에서는 회계 화면만 쓴다. 랭킹·회원은 홈페이지에 이미 있다
if (CONFIG.moneyOnly) TABS = [
  ['회비', ['dues'], '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>'],
  ['장부', ['book'], TABS[4][2]]
];

var ready = false, tab = TABS[0][1][0], asOf = '', filter = '재적', query = '';
var now = new Date(), year = now.getFullYear(), month = now.getMonth() + 1;
var form = null, confirmId = null, review = null, notice = '', editDues = false, account = false, waiting = [], checking = !!CONFIG.home, signup = false, members = null, syncNote = '';
var ocr = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ocr;

var $ = function (id) { return document.getElementById(id); };
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function won(n) { return n.toLocaleString('ko-KR') + '원'; }
function num(v) { return parseInt(String(v).replace(/[^0-9-]/g, ''), 10) || 0; }
function ym() { return year + '-' + String(month).padStart(2, '0'); }
function statusOf(p) { return p.guest ? '게스트' : (p.status === '휴회' || p.status === '탈회') ? p.status : '재적'; }
function roster() { return S.players.slice().sort(function (a, b) { return dn(a.name).localeCompare(dn(b.name), 'ko'); }); }

// ---------- 랭킹 데이터 (해단모에서 읽기 전용) ----------
function apply(json) {
  var o = JSON.parse(json);
  if (!o || !o.players || !o.matches) throw new Error('형식');
  o.adj = o.adj || []; o.moves = o.moves || []; o.seasons = o.seasons || [SEASON];
  S = o; ready = true;
}
function load() {
  try { var c = localStorage.getItem(CACHE); if (c) { apply(c); if (!CONFIG.moneyOnly) Site.data(c); } } catch (e) {}
  $('status').textContent = '불러오는 중…';
  draw();
  fetch(RANK_URL, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      var json = d.fields.json.stringValue;
      apply(json);
      if (!CONFIG.moneyOnly) Site.data(json);
      try { localStorage.setItem(CACHE, json); } catch (e) {}
      $('status').textContent = '해단모 최신';
      draw();
    })
    .catch(function () { $('status').textContent = ready ? '오프라인 · 저장된 자료' : '연결 실패'; draw(); });
}

// ---------- 화면 ----------
// 제목을 누르면 정렬(홈페이지와 같은 방식). 순위 번호는 실제 순위 그대로
var rankSort = { c: 'rank', d: 1 };
var RANK_COLS = [['rank', '순위'], ['grade', '등급'], ['name', '이름'], ['w', '승'], ['l', '패'], ['pct', '%'], ['pt', '점수']];
function sortRanks(list, C) {
  var GRADE = { S: 0, A: 1, B: 2, C: 3 }, c = rankSort.c;
  function v(x) {
    var s = C.st[x.id], n = s.w + s.l;
    return c === 'rank' ? x.i : c === 'grade' ? GRADE[P(x.id).grade] : c === 'name' ? dn(P(x.id).name) : c === 'pct' ? (n ? s.w / n : -1) : s[c];
  }
  return list.sort(function (x, y) {
    var p = v(x), q = v(y), r = typeof p === 'string' ? p.localeCompare(q, 'ko') : p - q;
    return r * rankSort.d || x.i - y.i;
  });
}
function rankHead() {
  return '<tr>' + RANK_COLS.map(function (col) {
    var on = rankSort.c === col[0] && !(col[0] === 'rank' && rankSort.d === 1);
    return '<th class="sort' + (col[0] === 'name' ? ' name' : '') + (on ? ' on' : '') + '" data-act="sort" data-v="' + col[0] + '">' + col[1] + (on ? (rankSort.d > 0 ? '▲' : '▼') : '') + '</th>';
  }).join('') + '</tr>';
}
function rankView() {
  if (!ready) return '<div class="empty">랭킹을 불러오지 못했습니다.</div>';
  var C = calc(asOf || null);
  var prev = C.prev ? C.prev.filter(function (id) { return !isOff(P(id)); }) : null;
  var rows = C.order.filter(function (id) { return !isOff(P(id)); }).slice(0, S.rankLimit || 41).map(function (id, i) { return { id: id, i: i }; });
  rows = sortRanks(rows, C).map(function (x) {
    var id = x.id, i = x.i, p = P(id), s = C.st[id], n = s.w + s.l, pi = prev ? prev.indexOf(id) : -1;
    return '<tr><td><b>' + (i + 1) + '</b>' + (pi > i ? ' <span class="up">▲' + (pi - i) + '</span>' : '') + '</td><td><span class="g">' + p.grade +
      '</span></td><td class="name">' + esc(dn(p.name)) + '</td><td>' + s.w + '</td><td>' + s.l + '</td><td>' + (n ? Math.round(s.w / n * 100) : '-') + '</td><td><b>' + s.pt + '</b></td></tr>';
  }).join('');
  return '<table>' + rankHead() + rows + '</table>';
}

function memberView() {
  if (!ready) return '<div class="empty">명단을 불러오지 못했습니다.</div>';
  var list = roster().filter(function (p) { return statusOf(p) === filter && dn(p.name).indexOf(query) >= 0; });
  var head = '<div class="sec"><span>' + filter + '</span><span>' + list.length + '명</span></div>';
  return head + (list.map(function (p) {
    return '<div class="row"><span class="g">' + p.grade + '</span><span class="grow">' + esc(dn(p.name)) + '</span><span class="sub">' + statusOf(p) + '</span></div>';
  }).join('') || '<div class="empty">해당하는 사람이 없습니다.</div>') +
    '<div class="empty sub">명단·등급·상태는 해단모 사이트에서 고치면 여기에 반영됩니다.</div>';
}

// 회비·장부: 로그인을 켠 뒤에는 승인된 회원이 보고, 임원·관리자가 고친다
function canView() { var u = Auth.user(); return !CONFIG.login || !!u && u.role !== 'pending' && Store.ready(); }
function canEdit() { var u = Auth.user(); return !CONFIG.login || !!u && (u.role === 'manager' || u.role === 'admin') && Store.ready(); }
function lockedView() {
  var u = Auth.user();
  if (checking) return '<div class="empty">로그인 확인 중…</div>';
  return '<div class="empty">' + (!u ? '로그인하면 볼 수 있습니다.<button class="primary" data-act="account">로그인</button>'
    : u.role === 'pending' ? '관리자 승인을 기다리는 중입니다.<button class="primary" data-act="connect">다시 확인</button>'
    : esc(syncNote || '자료를 불러오는 중…') + '<button class="primary" data-act="connect">다시 불러오기</button>') + '</div>';
}
async function connect() {
  var u = Auth.user();
  if (!u || u.role === 'pending') return;
  try { await Store.connect(u.role === 'manager' || u.role === 'admin'); syncNote = ''; }
  catch (e) { syncNote = '공유 자료를 불러오지 못했습니다.'; }
  draw();
}
function duesView() {
  if (!canView()) return lockedView();
  if (!ready) return '<div class="empty">명단을 불러오지 못했습니다.</div>';
  var d = Store.data(), paid = d.paid[ym()] || {};
  var members = roster().filter(function (p) { return statusOf(p) === '재적' || paid[p.id]; });
  var done = members.filter(function (p) { return paid[p.id]; });
  var sum = done.reduce(function (s, p) { return s + paid[p.id].amount; }, 0);
  var html = '<div class="sum"><div class="sub">' + month + '월 납부</div><div class="big">' + won(sum) + '</div><div class="three">' +
    '<div><span>납부</span>' + done.length + '명</div><div><span>미납</span>' + (members.length - done.length) + '명</div><div' + (canEdit() ? ' data-act="editDues"' : '') + '><span>월 / 연납</span>' + d.dues / 10000 + '만 / ' + d.annual / 10000 + '만</div></div></div>';
  if (editDues) return html + '<label>월 회비 (원)</label><input id="dues" inputmode="numeric" value="' + d.dues + '"><label>연납 (원)</label><input id="annual" inputmode="numeric" value="' + d.annual + '"><button class="primary" data-act="setDues">저장</button><button class="x" data-act="cancelDues">취소</button>';
  html += members.filter(function (p) { return !paid[p.id]; }).concat(done).map(function (p) {
    var on = paid[p.id];
    return '<div class="row"><span class="g">' + p.grade + '</span><span class="grow">' + esc(dn(p.name)) + (on ? '<div class="sub">' + on.date + ' · ' + (on.annual ? '연납' : won(on.amount)) + '</div>' : '') +
      '</span><button class="check' + (on ? ' on' : '') + '" ' + (canEdit() ? 'data-act="paid"' : 'disabled') + ' data-id="' + p.id + '">' + (on ? '✓ 납부' : '미납') + '</button></div>';
  }).join('');
  return html;
}

function bookView() {
  if (!canView()) return lockedView();
  if (review) return reviewView();
  if (form) return formView();
  var t = Store.totals(year), list = Store.ledger(year);
  var html = '<div class="sum"><div class="sub">' + year + '년 잔액</div><div class="big">' + won(t.balance) + '</div><div class="three">' +
    '<div' + (canEdit() ? ' data-act="carry"' : '') + '><span>' + (year === +Store.data().start.date.slice(0, 4) ? '시작 잔액' : '전년도 이월') + '</span>' + won(t.carry) + '</div><div><span>수입</span>' + won(t.inc) + '</div><div><span>지출</span>' + won(t.out) + '</div></div></div>';
  html += list.map(function (e) {
    var tail = e.auto || !canEdit() ? '' : confirmId === e.id ? '<button class="x" data-act="del" data-id="' + e.id + '">삭제 확인</button>' : '<button class="x" data-act="ask" data-id="' + e.id + '">✕</button>';
    return '<div class="row"><span class="grow">' + esc(e.cat) + '<div class="sub">' + e.date + (e.memo ? ' · ' + esc(e.memo) : '') + '</div></span><span class="money' + (e.type === 'in' ? ' plus' : '') + '">' +
      (e.type === 'in' ? '+' : '−') + won(e.amount) + '</span>' + tail + '</div>';
  }).join('') || '<div class="empty">아직 기록이 없습니다.</div>';
  if (!canEdit()) return html;
  return (notice ? '<div class="sub note">' + esc(notice) + '</div>' : '') + html + '<div style="height:70px"></div><div class="fab two">' +
    (ocr ? '<label class="primary">캡처 올리기<input id="shots" type="file" accept="image/*" multiple hidden></label><button class="primary second" data-act="new">직접 입력</button>'
      : '<button class="primary" data-act="new">수입·지출 입력</button>') + '</div>';
}

function formView() {
  if (form.carry) return '<label>' + year + '년 시작 금액 (원)</label><input id="carry" inputmode="numeric" value="' + Store.carryOf(year) + '">' +
    '<button class="primary" data-act="saveCarry">저장</button><button class="x" data-act="cancel">취소</button>';
  return '<div class="seg"><button data-act="type" data-v="in" class="' + (form.type === 'in' ? 'on' : '') + '">수입</button><button data-act="type" data-v="out" class="' + (form.type === 'out' ? 'on' : '') + '">지출</button></div>' +
    '<label>항목</label><div class="chips">' + CATS[form.type].map(function (c) { return '<button data-act="cat" data-v="' + c + '" class="' + (form.cat === c ? 'on' : '') + '">' + c + '</button>'; }).join('') + '</div>' +
    '<label>금액 (원)</label><input id="amount" inputmode="numeric" value="' + esc(form.amount) + '">' +
    '<label>날짜</label><input id="date" type="date" value="' + form.date + '">' +
    '<label>내용</label><input id="memo" value="' + esc(form.memo) + '" placeholder="예: 12월 월례대회 우승 박승태">' +
    '<div class="sub" id="err"></div><button class="primary" data-act="save">저장</button><button class="x" data-act="cancel">취소</button>';
}

// ---------- 캡처 올리기 ----------
function memberIn(name) {
  var hit = S.players.filter(function (p) { return !p.guest && name.indexOf(dn(p.name)) >= 0; })
    .sort(function (a, b) { return dn(b.name).length - dn(a.name).length; });
  return hit[0] || null;
}
function prepare(rows) {
  var d = Store.data(), keys = {};
  return rows.filter(function (r) { var k = rowKey(r); if (keys[k]) return false; keys[k] = 1; return true; }).map(function (r) {
    r.key = rowKey(r);
    r.saved = Store.seen(r.key);
    var p = r.type === 'in' && ready ? memberIn(r.name) : null;
    var paid = p && (d.paid[r.date.slice(0, 7)] || {})[p.id];
    r.player = p ? p.id : 0;
    var annual = p && r.amount === d.annual;
    var inStart = r.date && r.date <= d.start.date;
    // 11·12월에 낸 연납은 다음 해 것으로 본다 (확인 화면에서 바꿀 수 있다)
    r.cat = r.type === 'out' ? (/상금/.test(r.name) ? '월례대회 상금' : /회식/.test(r.name) ? '회식' : '기타')
      : annual ? '연납 ' + (+r.date.slice(0, 4) + (+r.date.slice(5, 7) >= 11 ? 1 : 0))
      : p && r.amount === d.dues && !paid ? '회비' : /찬조/.test(r.name) ? '찬조' : '기타';
    r.note = r.saved ? '이미 저장한 거래' : inStart ? '시작 잔액에 이미 들어 있는 거래' : paid && r.amount === d.dues ? '이 달 회비가 이미 체크됨 · 확인 후 선택' : r.check;
    r.use = !r.saved && !inStart && !(paid && r.amount === d.dues);
    return r;
  });
}
function toBase64(file) {
  return new Promise(function (ok, fail) {
    var f = new FileReader();
    f.onload = function () { ok(f.result.split(',')[1]); };
    f.onerror = fail;
    f.readAsDataURL(file);
  });
}
async function readShots(files) {
  $('status').textContent = '캡처 읽는 중…';
  try {
    var rows = [];
    for (var i = 0; i < files.length; i++) rows = rows.concat(parseStatement(await ocr.postMessage(await toBase64(files[i])), td()));
    if (rows.length) { review = prepare(rows); notice = ''; }
    else notice = '거래를 찾지 못했습니다. 거래내역 목록이 보이는 화면을 올려 주세요.';
  } catch (e) { notice = '캡처를 읽지 못했습니다.'; }
  $('status').textContent = '';
  scrollTo(0, 0);
  draw();
}
function reviewView() {
  var n = review.filter(function (r) { return r.use; }).length;
  return '<div class="sec"><span>읽은 거래 ' + review.length + '건 · 캡처와 비교해 주세요</span></div>' + review.map(function (r, i) {
    var y = +(r.date || td()).slice(0, 4);
    var cats = r.type === 'in' ? (r.player ? ['회비', '연납 ' + y, '연납 ' + (y + 1)] : []).concat(CATS.in) : CATS.out;
    return '<div class="card' + (r.use ? '' : ' off') + '"><div class="line"><button class="check' + (r.use ? ' on' : '') + '" data-act="use" data-id="' + i + '"' + (r.saved ? ' disabled' : '') + '>' + (r.use ? '✓ 저장' : '제외') + '</button>' +
      '<span class="grow">' + esc(r.name || '(이름 못 읽음)') + '</span><button class="money kind' + (r.type === 'in' ? ' plus' : '') + '" data-act="flip" data-id="' + i + '">' + (r.type === 'in' ? '입금' : '출금') + '</button></div>' +
      '<div class="line"><input type="date" data-row="' + i + '" data-k="date" value="' + r.date + '"><input inputmode="numeric" data-row="' + i + '" data-k="amount" value="' + r.amount.toLocaleString('ko-KR') + '">' +
      '<select data-row="' + i + '" data-k="cat">' + cats.map(function (c) { return '<option' + (c === r.cat ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div>' +
      (r.note ? '<div class="sub warn">' + esc(r.note) + '</div>' : '') + '</div>';
  }).join('') + '<div class="sub warn" id="err"></div><button class="primary" data-act="commit">' + n + '건 저장</button><button class="x" data-act="discard">취소</button>';
}

function tools() {
  if (SITE_PAGES[tab]) return '';
  if (tab === 'rank') {
    if (!ready) return '<button data-act="reload">다시 시도</button>';
    var dates = {}; S.matches.forEach(function (m) { dates[m.date] = 1; });
    return '<select id="asOf" aria-label="기준일"><option value="">최신 랭킹 ▾</option>' + Object.keys(dates).sort().reverse().map(function (d) {
      return '<option' + (d === asOf ? ' selected' : '') + '>' + d + '</option>';
    }).join('') + '</select><button data-act="reload">↻ 새로고침</button>';
  }
  if (tab === 'member') return ['재적', '게스트', '휴회', '탈회'].map(function (f) {
    return '<button data-act="filter" data-v="' + f + '" class="' + (f === filter ? 'on' : '') + '">' + f + '</button>';
  }).join('') + '<input id="q" placeholder="이름 검색" value="' + esc(query) + '">';
  var y = '<button data-act="year" data-v="-1" aria-label="이전 해">‹</button><b>' + year + '년</b><button data-act="year" data-v="1" aria-label="다음 해">›</button>';
  if (tab === 'book') return y;
  return '<button data-act="month" data-v="-1" aria-label="이전 달">‹</button><b>' + year + '년 ' + month + '월</b><button data-act="month" data-v="1" aria-label="다음 달">›</button>';
}

// ---------- 로그인 ----------
var ROLE = { pending: '승인 대기', member: '회원', manager: '임원', admin: '관리자' };
function accountView() {
  var u = Auth.user();
  var err = '<div class="sub warn" id="err"></div>';
  if (u) return '<div class="sum"><div class="sub">' + ROLE[u.role] + '</div><div class="big">' + esc(u.name || '이름 없음') + '</div></div>' +
    (u.role === 'pending' ? '<div class="empty sub">관리자가 승인하면 회비·장부를 볼 수 있습니다.</div>' : '') + (u.role === 'admin' ? membersView() : '') + (u.role === 'manager' ? waitingView() : '') +
    '<button class="primary" data-act="closeAccount">닫기</button><button class="x" data-act="logout">로그아웃</button>';
  return '<div class="seg"><button data-act="mode" data-v="in" class="' + (signup ? '' : 'on') + '">로그인</button><button data-act="mode" data-v="up" class="' + (signup ? 'on' : '') + '">처음 가입</button></div>' +
    (signup ? '<label>이름 (해단모에 등록된 이름)</label><input id="uname" autocomplete="name">' : '') +
    '<label>아이디 (영문 소문자·숫자 4~20자)</label><input id="uid" autocapitalize="none" autocorrect="off" autocomplete="username">' +
    '<label>비밀번호 (8자 이상)</label><input id="upw" type="password" autocomplete="' + (signup ? 'new-password' : 'current-password') + '">' +
    (signup ? '<label>비밀번호 확인</label><input id="upw2" type="password" autocomplete="new-password">' : '') + err +
    '<button class="primary" data-act="submit">' + (signup ? '가입하기' : '로그인') + '</button>' +
    (Auth.canGoogle() ? '<button class="primary login google" data-act="google">Google로 로그인</button>' : '') +
    '<button class="x" data-act="closeAccount">닫기</button>';
}
// 입력한 글자가 지워지지 않게, 실패하면 안내 문구만 바꾼다
function attempt(run) {
  var box = $('err');
  if (box) box.textContent = '';
  run().then(function () { draw(); connect(); loadMembers(); }, function (e) {
    var text = e && e.message || String(e);
    if ($('err') && !/cancel/.test(text)) $('err').textContent = text;
  });
}
function membersView() {
  if (!members) return '<div class="empty sub">가입자를 불러오는 중…</div>';
  var me = Auth.user().uid;
  var list = members.filter(function (m) { return m.uid !== me && m.role !== 'admin'; }).sort(function (a, b) { return (a.role === 'pending' ? 0 : 1) - (b.role === 'pending' ? 0 : 1); });
  return '<div class="sec"><span>가입자</span><span>' + list.length + '명</span></div>' + (list.map(function (m) {
    var btn = function (role, text) { return '<button class="check" data-act="role" data-v="' + role + '" data-uid="' + esc(m.uid) + '">' + text + '</button>'; };
    return '<div class="row"><span class="grow">' + esc(m.name || '이름 없음') + '<div class="sub">' + ROLE[m.role] + '</div></span>' +
      (m.role === 'pending' ? btn('member', '승인') : m.role === 'member' ? btn('manager', '임원') + btn('pending', '해제') : btn('member', '회원')) + '</div>';
  }).join('') || '<div class="empty sub">아직 가입한 사람이 없습니다.</div>');
}
function waitingView() {
  if (!waiting.length) return '<div class="empty sub">새 가입 신청이 없습니다.</div>';
  return '<div class="sec"><span>가입 신청</span><span>' + waiting.length + '건</span></div>' + waiting.map(function (m) {
    return '<div class="row"><span class="grow">' + esc(m.name || '이름 없음') + '<div class="sub">승인은 관리자가 합니다</div></span></div>';
  }).join('');
}
function loadMembers() {
  loadWaiting();
  var u = Auth.user();
  if (!u || u.role !== 'admin') return;
  Auth.members().then(function (list) { members = list; draw(); }, function () { members = []; draw(); });
}
function drawMe() {
  var u = Auth.user();
  $('me').hidden = !CONFIG.login;
  var n = u && (u.role === 'admin' || u.role === 'manager') ? waiting.length : 0;
  $('me').innerHTML = esc(u ? (u.name || ROLE[u.role]) : '로그인') + (n ? '<span class="badge">가입 신청 ' + n + '</span>' : '');
}
// 관리자·임원에게 새 가입 신청을 알린다
function loadWaiting() {
  var u = Auth.user();
  if (!CONFIG.login || !u || (u.role !== 'admin' && u.role !== 'manager')) { waiting = []; return; }
  Auth.pending().then(function (list) { waiting = list; drawMe(); if (account) drawMain(); }, function () {});
}
addEventListener('visibilitychange', function () { if (!document.hidden) loadWaiting(); });

function drawMain() {
  var site = !account && !!SITE_PAGES[tab];
  $('main').hidden = site;
  if (!CONFIG.moneyOnly) Site.show(site ? tab : '');
  if (site) return;
  $('main').innerHTML = account ? accountView() : { rank: rankView, member: memberView, dues: duesView, book: bookView }[tab]();
}
function draw() {
  var pages = groupOf(tab)[1];
  $('title').textContent = TITLES[tab];
  $('pages').innerHTML = pages.length > 1 ? pages.map(function (p) { return '<button data-act="tab" data-v="' + p + '" class="' + (p === tab ? 'on' : '') + '">' + TITLES[p] + '</button>'; }).join('') : '';
  $('pages').hidden = pages.length < 2 || account;
  $('tools').innerHTML = tools();
  $('tools').hidden = !$('tools').innerHTML;
  drawMe();
  drawMain();
  movePill();
  if (!CONFIG.moneyOnly) Site.show(!account && SITE_PAGES[tab] ? tab : '');   // 제목줄 높이가 정해진 뒤 자리 맞춤
}
function movePill() {
  var buttons = $('nav').querySelectorAll('button');
  buttons.forEach(function (b) {
    var on = groupOf(tab)[0] === b.dataset.g;
    b.className = on ? 'on' : '';
    if (on) { $('pill').style.left = (b.offsetLeft + b.offsetWidth / 2 - 34) + 'px'; $('pill').style.width = '68px'; }
  });
}
addEventListener('resize', movePill);

// ---------- 입력 ----------
function keep() { ['amount', 'date', 'memo'].forEach(function (k) { if ($(k)) form[k] = $(k).value; }); }

var actions = {
  account: function () {
    if (CONFIG.home && !Auth.user()) { location.href = CONFIG.home + '?login=club'; return false; }
    account = true; members = null; scrollTo(0, 0); loadMembers(); },
  closeAccount: function () { account = false; },
  logout: function () { Auth.logout(); Store.disconnect(); review = null; form = null; members = null; },
  connect: function () { Auth.resume().then(connect, function () { syncNote = '연결하지 못했습니다.'; draw(); }); },
  mode: function (v) { signup = v === 'up'; },
  google: function () { attempt(Auth.google); return false; },
  submit: function () {
    var id = $('uid').value, pw = $('upw').value, name = signup ? $('uname').value : '';
    if (signup && pw !== $('upw2').value) { $('err').textContent = '비밀번호 확인이 다릅니다.'; return false; }
    attempt(function () { return signup ? Auth.signUp(id, pw, name) : Auth.signIn(id, pw); });
    return false;
  },
  role: function (v, i, el) { Auth.setRole(el.dataset.uid, v).then(loadMembers, loadMembers); },
  use: function (v, i) { review[i].use = !review[i].use; },
  flip: function (v, i) { var r = review[i]; r.type = r.type === 'in' ? 'out' : 'in'; r.cat = '기타'; },
  discard: function () { review = null; },
  commit: function () {
    var chosen = review.filter(function (r) { return r.use; });
    if (chosen.some(function (r) { return !r.date || r.amount <= 0; })) { $('err').textContent = '날짜나 금액이 빈 거래가 있습니다.'; return false; }
    chosen.forEach(function (r) {
      var annual = r.type === 'in' && r.cat.indexOf('연납 ') === 0 ? +r.cat.slice(3) : 0;
      Store.importRow(r.key, { date: r.date, amount: r.amount, type: r.type, cat: r.cat, memo: r.name, annual: annual, member: annual || (r.cat === '회비' && r.type === 'in') ? r.player : 0 });
    });
    if (chosen.length) year = +chosen[0].date.slice(0, 4);
    notice = chosen.length + '건을 저장했습니다.';
    review = null; scrollTo(0, 0);
  },
  group: function (v) { var t = TABS.filter(function (x) { return x[0] === v; })[0]; actions.tab(lastPage[v] || t[1][0]); },
  tab: function (v) { tab = v; lastPage[groupOf(v)[0]] = v; account = false; review = null; notice = ''; editDues = false; form = null; confirmId = null; scrollTo(0, 0); },
  sort: function (v) {
    if (rankSort.c === v) rankSort.d = -rankSort.d;
    else rankSort = { c: v, d: v === 'rank' || v === 'grade' || v === 'name' ? 1 : -1 };
  },
  reload: function () { load(); Site.reload(); },
  filter: function (v) { filter = v; },
  year: function (v) { year += +v; form = null; },
  month: function (v) { month += +v; if (month < 1) { month = 12; year--; } if (month > 12) { month = 1; year++; } },
  editDues: function () { editDues = true; },
  cancelDues: function () { editDues = false; },
  setDues: function () { var v = num($('dues').value), a = num($('annual').value); if (v > 0 && a > 0) { Store.setDues(v, a); editDues = false; } },
  paid: function (v, id) { Store.togglePaid(ym(), id, td()); },
  new: function () { form = { type: 'out', cat: '회식', amount: '', date: td(), memo: '' }; scrollTo(0, 0); },
  carry: function () { form = { carry: true }; },
  saveCarry: function () { Store.setCarry(year, num($('carry').value)); form = null; },
  type: function (v) { keep(); form.type = v; form.cat = CATS[v][0]; },
  cat: function (v) { keep(); form.cat = v; },
  cancel: function () { form = null; },
  save: function () {
    keep();
    var amount = num(form.amount);
    if (amount <= 0 || !form.date) { $('err').textContent = '금액과 날짜를 확인해 주세요.'; return false; }
    Store.add({ type: form.type, cat: form.cat, amount: amount, date: form.date, memo: form.memo.trim() });
    year = +form.date.slice(0, 4); form = null;
  },
  ask: function (v, id) { confirmId = id; },
  del: function (v, id) { Store.remove(id); confirmId = null; }
};

document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]');
  if (!el) return;
  if (actions[el.dataset.act](el.dataset.v, +el.dataset.id, el) !== false && el.dataset.act !== 'reload') draw();
});
document.addEventListener('input', function (e) {
  if (e.target.id === 'q') { query = e.target.value.trim(); drawMain(); }
  if (e.target.id === 'asOf') { asOf = e.target.value; drawMain(); }
  var d = e.target.dataset;
  if (review && d.row !== undefined) review[d.row][d.k] = d.k === 'amount' ? num(e.target.value) : e.target.value;
});
document.addEventListener('change', function (e) {
  if (e.target.id === 'shots' && e.target.files.length) readShots(e.target.files);
});

$('nav').insertAdjacentHTML('beforeend', TABS.map(function (t) {
  return '<button data-act="group" data-v="' + t[0] + '" data-g="' + t[0] + '"><svg viewBox="0 0 24 24">' + t[2] + '</svg>' + t[0] + '</button>';
}).join(''));
$('version').textContent = VERSION;
if (CONFIG.home) { $('home').href = CONFIG.home; $('home').hidden = false; }
load();
Store.onStatus(function (text) { $('status').textContent = text; if (/다시|못했/.test(text)) { notice = text; draw(); } });
if (CONFIG.login) Auth.resume().then(function () {
  checking = false;
  if (!Auth.user()) Store.disconnect();
  else if (/[?&]account=/.test(location.search)) { account = true; loadMembers(); }
  loadWaiting(); draw(); connect();
}, function () { checking = false; draw(); });
