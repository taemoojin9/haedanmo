var VERSION = window.APP_VERSION || '해단모 클럽 1.0 (1) · 2026.12.28 빌드';
var RANK_URL = 'https://firestore.googleapis.com/v1/projects/haedanmo/databases/(default)/documents/app/state';
var CACHE = 'haedanmo-rank-cache';

// 화면 하나하나
var TITLES = { rank: '랭킹', log: '기록', per: '개인기록', h2h: '상대전적', sihap: '시합날', trn: '대진표', award: '입상', member: '회원', rule: '규정', approve: '가입 승인', court: '송정 코트', dues: '회비', book: '장부' };
// 홈페이지 코드를 그대로 보여 주는 화면
var SITE_PAGES = { log: 1, per: 1, h2h: 1, sihap: 1, trn: 1, award: 1, rule: 1 };
// 아래 메뉴는 다섯 묶음. 묶음 안의 화면은 위에서 고른다
var TABS = [
  ['랭킹', ['rank'], '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8"/>'],
  ['기록', ['log', 'per', 'h2h'], '<path d="M5 6h14M5 12h14M5 18h9"/>'],
  ['대회', ['sihap', 'trn', 'award'], '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>'],
  ['회원', ['member', 'rule', 'approve'], '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6"/>'],
  ['회계', ['dues', 'book'], '<path d="M5 4h13a1 1 0 0 1 1 1v15H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6"/>']
];
var lastPage = {};
function isAdmin() { var u = Auth.user(); return !!u && u.role === 'admin'; }
// 총무는 임원 가운데 회비·장부를 입력하는 사람. 가입 승인·대진표는 모든 임원이 한다
function isStaff(u) { return u.role === 'manager' || u.role === 'treasurer'; }
function keepsBooks(u) { return u.role === 'admin' || u.role === 'treasurer'; }
// 가입 승인: 관리자는 모든 권한을 정하고, 임원은 신청을 '회원'으로 승인만 한다
function canApprove() { var u = Auth.user(); return !!u && (u.role === 'admin' || isStaff(u)); }
// 탈회한 사람: 로그인과 다른 화면은 그대로 두고 회비·장부·코트만 숨긴다.
// 서버에서는 자동 프로그램(tools/mail_notice)이 권한을 'left'로 바꿔 회비·장부 읽기를 막는다. 명단을 바꾼 직후에는 명단으로 안다
function isLeft() {
  var u = Auth.user();
  if (!u || u.role === 'pending' || u.role === 'admin') return false;
  if (u.role === 'left') return true;
  var same = ready ? S.players.filter(function (p) { return !p.guest && (u.playerId ? p.id === u.playerId : dn(p.name) === String(u.name).trim()); }) : [];
  return same.length > 0 && same.every(function (p) { return p.status === '탈회'; });
}
function canCourt() { var u = Auth.user(); return !!window.Courts && !isLeft() && (!window.ANDROID || !!ANDROID.courtTest || (!!u && !!u.role && u.role !== 'pending')); }
// 일반 회원은 빈 코트 조회만 한다. 예약은 임원·총무·관리자 (courtTest는 가상폰 점검용)
function canBook() { return !window.ANDROID || ANDROID.courtTest === 'book' || canApprove(); }
function groupOf(page) { return TABS.filter(function (t) { return t[1].indexOf(page) >= 0; })[0]; }
var CATS = { in: ['찬조', '입회비', '게스트비', '기타'], out: ['회식', '월례대회 상금', '코트·공', '비품', '기타'] };

// 홈페이지(club/)에서는 회계 화면만 쓴다. 랭킹·회원은 홈페이지에 이미 있다
if (CONFIG.moneyOnly) TABS = [
  ['회비', ['dues'], '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>'],
  ['장부', ['book'], TABS[4][2]]
];
// 송정 코트: '대회'와 '회원' 사이. 안드로이드는 승인된 회원으로 로그인했을 때 보이고, 일반 회원은 조회만 한다(아이폰은 임원용 앱에만 있다)
else if (window.Courts) TABS.splice(3, 0, ['코트', ['court'], '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M12 5v14M3 9h18M3 15h18"/>']);

var ready = false, tab = TABS[0][1][0], asOf = '', filter = '재적', query = '';
var now = new Date(), year = now.getFullYear(), month = now.getMonth() + 1;
var form = null, confirmId = null, review = null, notice = '', editDues = false, payForm = null, account = false, waiting = [], checking = !!CONFIG.home, signup = false, members = null, syncNote = '';
var ocr = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ocr;

var $ = function (id) { return document.getElementById(id); };
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function won(n) { return n.toLocaleString('ko-KR') + '원'; }
function num(v) { return parseInt(String(v).replace(/[^0-9-]/g, ''), 10) || 0; }
// 회비 화면이 처음 여는 달: 2027년 1월 전에는 1월 (2026년은 모두 체크해 둠), 그 뒤에는 이번 달
function duesStart() { var t = td().slice(0, 7); return t < '2027-01' ? '2027-01' : t; }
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
  return fetch(RANK_URL, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      var json = d.fields.json.stringValue;
      apply(json);
      if (!CONFIG.moneyOnly) Site.data(json);
      try { localStorage.setItem(CACHE, json); } catch (e) {}
      $('status').textContent = '';
      draw();
    })
    .catch(function () { $('status').textContent = ready ? '오프라인 · 저장된 자료' : '연결 실패'; draw(); });
}

// ---------- 회원 상태 관리 (관리자·총무) ----------
// 홈페이지와 같은 자료(app/state)를 고친다. 그사이 입력된 경기를 덮어쓰지 않도록
// 저장 직전에 다시 읽고, 읽은 뒤 바뀌었으면 저장하지 않는다
function canRoster() { var u = Auth.user(); return !!u && keepsBooks(u); }
async function changeRoster(change) {
  var r = await Auth.api('app/state');
  if (!r.ok) throw new Error('자료를 읽지 못했습니다.');
  var d = await r.json();
  apply(d.fields.json.stringValue);
  var done = change();
  var json = JSON.stringify(S);
  var w = await Auth.api('app/state?updateMask.fieldPaths=json&updateMask.fieldPaths=at&currentDocument.updateTime=' + encodeURIComponent(d.updateTime),
    'PATCH', { fields: { json: { stringValue: json }, at: { integerValue: String(Date.now()) } } });
  if (!w.ok) { apply(d.fields.json.stringValue); throw new Error(w.status === 403 ? '저장할 권한이 없습니다.' : '저장하지 못했습니다. 다시 해 주세요.'); }
  if (!CONFIG.moneyOnly) Site.data(json);
  try { localStorage.setItem(CACHE, json); } catch (e) {}
  return done;
}
// 게스트를 정회원으로: 게스트 때 경기는 승급·점수에 넣지 않는다 (홈페이지와 같음)
function toMember(p) {
  S.matches.forEach(function (m) { if (m.w === p.id) m.gw = 1; if (m.l === p.id) m.gl = 1; });
  delete p.guest;
  p.joined = td();
  S.players.splice(S.players.indexOf(p), 1);
  S.players.push(p);
}
function register(name, grade) {
  var n = dn(name);
  if (!n) throw new Error('이름을 입력해 주세요.');
  var ex = S.players.filter(function (p) { return dn(p.name) === n; })[0];
  if (ex && !ex.guest) throw new Error('이미 있는 이름입니다.');
  if (ex) { ex.grade = grade; toMember(ex); return n + ' 님을 게스트에서 정회원으로 바꿨습니다.'; }
  S.players.push({ id: S.nid++, name: n, grade: grade, joined: td() });
  return n + ' 님을 정회원으로 등록했습니다.';
}
function setStatus(id, v) {
  var p = P(id);
  if (!p) throw new Error('명단에서 찾지 못했습니다.');
  if (v === '정회원') {
    if (p.guest) toMember(p);
    else if (isOff(p)) {   // 복귀하면 최하위부터
      delete p.status;
      var C = calc(), last = [td()].concat(S.matches.map(function (m) { return m.date; }), S.moves.map(function (x) { return x.date; })).sort().pop();
      S.moves.push({ id: S.nid++, date: last, p: id, to: C.order.length, memo: '복귀 · 최하위 배치' });
    }
  } else p.status = v;
  return dn(p.name) + ' 님 → ' + v;
}
function rosterSave(change) {
  if (busy) return false;
  busy = true; rosterNote = '저장 중…';
  changeRoster(change).then(function (text) { rosterNote = text; statusDraft = {}; newP = null; },
    function (e) { rosterNote = e.message || '저장하지 못했습니다.'; }).then(function () { busy = false; draw(); });
}
// 이름 오른쪽의 상태 풀다운. 고른 것은 '저장'을 눌러야 반영된다
function statusPick(p) {
  var now = statusOf(p), pick = statusDraft[p.id] || now;
  var choices = now === '게스트' ? [['게스트', '게스트'], ['정회원', '정회원 등록']] : [['재적', '재적'], ['휴회', '휴회'], ['탈회', '탈회']];
  return '<select class="role status' + (pick !== now ? ' changed' : '') + '" data-id="' + p.id + '" aria-label="상태">' + choices.map(function (c) {
    return '<option value="' + c[0] + '"' + (c[0] === pick ? ' selected' : '') + '>' + c[1] + '</option>';
  }).join('') + '</select>';
}
function newMemberForm() {
  return '<label>이름<input id="p_name" value="' + esc(newP.name) + '"></label><label>등급<select id="p_grade">' + ['S', 'A', 'B', 'C'].map(function (g) {
    return '<option' + (g === newP.grade ? ' selected' : '') + '>' + g + '</option>';
  }).join('') + '</select></label>' + (rosterNote ? '<div class="sub note">' + esc(rosterNote) + '</div>' : '') +
    '<button class="primary" data-act="addMember">등록</button><button class="x" data-act="newNo">취소</button>';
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
  var rows = C.order.filter(function (id) { return !isOff(P(id)); }).slice(0, S.rankLimit || 41).map(function (id, i) { return { id: id, i: i }; });
  rows = sortRanks(rows, C).map(function (x) {
    var id = x.id, i = x.i, p = P(id), s = C.st[id], n = s.w + s.l, d = rkMove(C, id, i);
    return '<tr><td><b>' + (i + 1) + '</b>' + (d ? ' <span class="' + (d > 0 ? 'up">▲' + d : 'down">▼' + -d) + '</span>' : '') + '</td><td><span class="g">' + p.grade +
      '</span></td><td class="name">' + esc(dn(p.name)) + '</td><td>' + s.w + '</td><td>' + s.l + '</td><td>' + (n ? Math.round(s.w / n * 100) : '-') + '</td><td><b>' + s.pt + '</b></td></tr>';
  }).join('');
  return '<table>' + rankHead() + rows + '</table>';
}

// 가입자가 명단의 누구인지: 직접 지정한 것이 먼저, 없으면 같은 이름
function playerOf(m) {
  return S.players.filter(function (p) { return !p.guest && (m.playerId ? p.id === m.playerId : dn(p.name) === String(m.name).trim()); })[0];
}
// 휴회·탈회 중인 사람이 가입을 신청하면 승인하는 사람이 알아보게 이름 옆에 표시한다
function offTag(m) {
  var p = ready && playerOf(m);
  return p && isOff(p) ? ' <span class="g offtag">' + (p.status === '휴회' ? '휴회 중' : '탈회') + '</span>' : '';
}
function memberView() {
  if (!ready) return '<div class="empty">명단을 불러오지 못했습니다.</div>';
  var u = Auth.user(), admin = !!u && u.role === 'admin' && !!members;
  var joined = {}, others = [];
  if (admin) members.forEach(function (m) {
    var who = playerOf(m);
    if (who) joined[who.id] = m; else if (m.uid !== u.uid) others.push(m);
  });
  var manage = canRoster();
  if (manage && newP) return newMemberForm();
  var list = roster().filter(function (p) { return statusOf(p) === filter && dn(p.name).indexOf(query) >= 0; });
  var head = '<div class="sec"><span>' + filter + (admin ? ' · 🎾 앱 가입 ' + list.filter(function (p) { return joined[p.id]; }).length + '명' : '') + '</span><span>' + list.length + '명</span></div>';
  return head + (list.map(function (p) {
    var m = joined[p.id];
    return '<div class="row"><span class="g">' + p.grade + '</span><span class="grow">' + esc(dn(p.name)) + (m ? '<span class="ball" role="img" aria-label="앱 가입" title="앱 가입">🎾</span>' + (m.role === 'member' ? '' : '<span class="app">' + ROLE[m.role] + '</span>') : '') + '</span>' + (manage ? statusPick(p) : '<span class="sub">' + statusOf(p) + '</span>') + '</div>';
  }).join('') || '<div class="empty">해당하는 사람이 없습니다.</div>') +
    (others.length ? '<div class="sec"><span>명단에 없는 이름으로 가입</span><span>' + others.length + '명</span></div>' + others.map(function (m) {
      return '<div class="row"><span class="grow">' + esc(m.name || '이름 없음') + '<span class="app">앱 · ' + ROLE[m.role] + '</span></span></div>';
    }).join('') : '') +
    (manage ? (rosterNote ? '<div class="sub note">' + esc(rosterNote) + '</div>' : '') +
      '<div class="empty sub">상태를 고른 뒤 저장을 누르면 홈페이지에도 반영됩니다.</div>' +
      '<div style="height:70px"></div><div class="fab two"><button class="primary" data-act="saveStatus"' + (Object.keys(statusDraft).length ? '' : ' disabled') + '>저장' +
      (Object.keys(statusDraft).length ? ' (' + Object.keys(statusDraft).length + ')' : '') + '</button><button class="primary second" data-act="newMember">정회원 등록</button></div>'
      : '<div class="empty sub">명단·등급·상태는 해단모 사이트에서 고치면 여기에 반영됩니다.</div>');
}

function isDemo(u) { return !!u && u.uid === CONFIG.demoUid; }
var DEMO_NOTE = '<div class="sub note">심사용 예시 자료입니다. 이름과 금액은 모두 가상입니다. (Sample data only)</div>';
// 회비·장부: 로그인을 켠 뒤에는 승인된 회원이 보고, 임원·관리자가 고친다
function canView() { var u = Auth.user(); return !CONFIG.login || !!u && u.role !== 'pending' && !isLeft() && Store.ready(); }
function canEdit() { var u = Auth.user(); return !CONFIG.login || !!u && keepsBooks(u) && !isLeft() && Store.ready(); }
function lockedView() {
  var u = Auth.user();
  if (checking) return '<div class="empty">로그인 확인 중…</div>';
  return '<div class="empty">' + (!u ? '로그인하면 볼 수 있습니다.<button class="primary" data-act="account">로그인</button>'
    : isLeft() ? '볼 수 없는 화면입니다.'
    : u.role === 'pending' ? '관리자 승인을 기다리는 중입니다.<button class="primary" data-act="connect">다시 확인</button>'
    : esc(syncNote || '자료를 불러오는 중…') + '<button class="primary" data-act="connect">다시 불러오기</button>') + '</div>';
}
async function connect() {
  var u = Auth.user();
  if (!u || u.role === 'pending' || isLeft()) return;
  try {
    if (isDemo(u)) Store.connectDemo(); else await Store.connect(keepsBooks(u));
    syncNote = '';
  }
  catch (e) { syncNote = '공유 자료를 불러오지 못했습니다.'; }
  draw();
}
function duesView() {
  if (!canView()) return lockedView();
  if (!ready) return '<div class="empty">명단을 불러오지 못했습니다.</div>';
  var d = Store.data(), paid = d.paid[ym()] || {}, demo = Store.demoPlayers();
  var members = demo || roster().filter(function (p) { return statusOf(p) === '재적' || paid[p.id]; });
  var done = members.filter(function (p) { return paid[p.id]; });
  var sum = done.reduce(function (s, p) { return s + paid[p.id].amount; }, 0);
  // 연납은 장부에 한 번만 적혀 그달 금액이 0원이므로 인원과 낸 금액을 따로 보여 준다
  var yearly = done.filter(function (p) { return paid[p.id].annual; });
  var annual = yearly.length ? '연납 ' + yearly.length + '명 · ' + won(yearly.reduce(function (s, p) { return s + Store.annualPaid(year, p.id); }, 0)) : '';
  var html = (demo ? DEMO_NOTE : '') + '<div class="sum"><div class="sub">' + month + '월 납부</div><div class="big same">' + (sum || !annual ? won(sum) : annual) + '</div>' + (sum && annual ? '<div class="sub">' + annual + '</div>' : '') + '<div class="three">' +
    '<div><span>납부</span>' + done.length + '명</div><div><span>미납</span>' + (members.length - done.length) + '명</div><div' + (canEdit() ? ' data-act="editDues"' : '') + '><span>월 / 연납</span>' + d.dues / 10000 + '만 / ' + d.annual / 10000 + '만<div class="sub">임원 월 ' + Store.officerDues() / 10000 + '만' + (canEdit() ? ' · 설정' : '') + '</div></div></div></div>';
  if (editDues) return html + '<label>월 회비 (원)</label><input id="dues" inputmode="numeric" value="' + d.dues + '"><label>연납 (원)</label><input id="annual" inputmode="numeric" value="' + d.annual + '">' +
    '<label>임원 월 회비 (원) · 연납 할인 없음</label><input id="officerDues" inputmode="numeric" value="' + Store.officerDues() + '">' +
    '<label>임원 (이름을 눌러 지정)</label><div class="chips">' + roster().filter(function (p) { return statusOf(p) === '재적'; }).map(function (p) {
      return '<button data-act="officer" data-id="' + p.id + '" class="' + (Store.isOfficer(p.id) ? 'on' : '') + '">' + esc(dn(p.name)) + '</button>';
    }).join('') + '</div>' +
    '<button class="primary" data-act="setDues">저장</button><button class="x" data-act="cancelDues">닫기</button>';
  html += members.filter(function (p) { return !paid[p.id]; }).concat(done).map(function (p) {
    var on = paid[p.id];
    return '<div class="row"><span class="g">' + p.grade + '</span><span class="grow">' + esc(dn(p.name)) + (Store.isOfficer(p.id) ? ' · ' + esc(Store.officerTitle(p.id)) : '') + (on ? '<div class="sub">' + on.date + ' · ' + (on.annual ? '연납 ' + won(Store.annualPaid(year, p.id)) : on.pre ? '일괄 체크' : won(on.amount)) + (on.memo ? ' · ' + esc(on.memo) : '') + (on.note ? ' · ' + esc(on.note) : '') + '</div>' : '') +
      '</span><button class="check' + (on ? ' on' : '') + '" ' + (canEdit() ? 'data-act="paid"' : 'disabled') + ' data-id="' + p.id + '">' + (on ? '✓ 납부' : '미납') + '</button></div>';
  }).join('');
  return html;
}

// 회비를 손으로 넣기: 한 달치 또는 연납
function payView() {
  var y = +td().slice(0, 4);
  var list = roster().filter(function (p) { return statusOf(p) === '재적'; });
  return '<label>회원</label><select id="payWho"><option value="">선택하세요</option>' + list.map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === payForm.id ? ' selected' : '') + '>' + esc(dn(p.name)) + '</option>';
    }).join('') + '</select>' +
    '<label>납부</label><div class="seg"><button data-act="payKind" data-v="month" class="' + (payForm.annual ? '' : 'on') + '">월 회비</button><button data-act="payKind" data-v="year" class="' + (payForm.annual ? 'on' : '') + '">연납</button></div>' +
    (payForm.annual
      ? '<label>몇 년치</label><select id="payYear">' + [y - 1, y, y + 1].map(function (v) { return '<option' + (v === payForm.year ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select>'
      : '<label>몇 월분</label><input id="payMonth" type="month" value="' + payForm.month + '">') +
    '<label>날짜 (입금일)</label><input id="payDate" type="date" value="' + payForm.date + '">' +
    '<label>금액 (원)</label><input id="payAmount" inputmode="numeric" value="' + esc(payForm.amount) + '">' +
    '<label>적요</label><input id="payMemo" value="' + esc(payForm.memo) + '" placeholder="비워 두면 회원 이름">' +
    '<label>비고</label><input id="payNote" value="' + esc(payForm.note) + '">' +
    '<div class="sub warn" id="err"></div><button class="primary" data-act="savePay">저장</button><button class="x" data-act="cancelPay">취소</button>';
}
function keepPay() {
  if ($('payWho')) payForm.id = +$('payWho').value;
  if ($('payYear')) payForm.year = +$('payYear').value;
  if ($('payMonth')) payForm.month = $('payMonth').value;
  if ($('payAmount')) payForm.amount = $('payAmount').value;
  if ($('payDate')) payForm.date = $('payDate').value;
  if ($('payMemo')) payForm.memo = $('payMemo').value;
  if ($('payNote')) payForm.note = $('payNote').value;
}

function bookView() {
  if (!canView()) return lockedView();
  if (review) return reviewView();
  if (payForm && canEdit()) return payView();
  if (form) return formView();
  var t = Store.totals(year), list = Store.ledger(year);
  var html = (Store.demoPlayers() ? DEMO_NOTE : '') + '<div class="sum"><div class="sub">' + year + '년 잔액</div><div class="big">' + won(t.balance) + '</div><div class="three">' +
    '<div' + (canEdit() ? ' data-act="carry"' : '') + '><span>' + (year === +Store.data().start.date.slice(0, 4) ? '시작 잔액' : '전년도 이월') + '</span>' + won(t.carry) + '</div><div><span>수입</span>' + won(t.inc) + '</div><div><span>지출</span>' + won(t.out) + '</div></div></div>';
  html += list.map(function (e) {
    var tail = e.auto || !canEdit() ? '' : confirmId === e.id ? '<button class="x" data-act="del" data-id="' + e.id + '">삭제 확인</button>' : '<button class="x" data-act="ask" data-id="' + e.id + '">✕</button>';
    return '<div class="row"><span class="grow">' + esc(e.memo || e.cat) + '<div class="sub">' + e.date + (e.memo ? ' · ' + esc(e.cat) : '') + (e.note ? ' · ' + esc(e.note) : '') + '</div></span><span class="money' + (e.type === 'in' ? ' plus' : '') + '">' +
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
    '<label>항목</label><div class="chips">' + (form.type === 'in' ? ['회비'].concat(CATS.in) : CATS.out).map(function (c) { return '<button data-act="cat" data-v="' + c + '" class="' + (form.cat === c ? 'on' : '') + '">' + c + '</button>'; }).join('') + '</div>' +
    '<label>날짜</label><input id="date" type="date" value="' + form.date + '">' +
    '<label>금액 (원)</label><input id="amount" inputmode="numeric" value="' + esc(form.amount) + '">' +
    '<label>적요</label><input id="memo" value="' + esc(form.memo) + '" placeholder="예: 12월 월례대회 우승 박승태">' +
    '<label>비고</label><input id="note" value="' + esc(form.note) + '">' +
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
    var annual = p && r.amount === Store.annualOf(p.id), monthly = p && r.amount === Store.duesOf(p.id);
    var inStart = r.date && r.date <= d.start.date;
    // 11·12월에 낸 연납은 다음 해 것으로 본다 (확인 화면에서 바꿀 수 있다)
    r.cat = r.type === 'out' ? (/상금/.test(r.name) ? '월례대회 상금' : /회식/.test(r.name) ? '회식' : '기타')
      : annual ? '연납 ' + (+r.date.slice(0, 4) + (+r.date.slice(5, 7) >= 11 ? 1 : 0))
      : monthly && !paid ? '회비' : /찬조/.test(r.name) ? '찬조' : '기타';
    r.note = r.saved ? '이미 저장한 거래' : inStart ? '시작 잔액에 이미 들어 있는 거래' : paid && monthly ? '이 달 회비가 이미 체크됨 · 확인 후 선택' : r.check;
    r.use = !r.saved && !inStart && !(paid && monthly);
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
    if (rows.length) { review = prepare(rows); notice = ''; tab = 'book'; lastPage[groupOf(tab)[0]] = tab; }
    else notice = '거래를 찾지 못했습니다. 거래내역 목록이나 거래 1건의 상세 화면을 올려 주세요.';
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

// ---------- 캡쳐한 그림 ----------
// 저장·공유는 기기에 맡긴다. 아이폰은 공유 창 하나에 '이미지 저장'과 복사가 함께 있다
var shotUrl = '';
function showShot(url) {
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(url)) return;
  shotUrl = url;
  var box = $('shot');
  if (!box) { box = document.createElement('div'); box.id = 'shot'; document.body.appendChild(box); }
  var ios = window.webkit && webkit.messageHandlers.share, two = window.ANDROID && ANDROID.share;
  box.innerHTML = '<div class="pic"><img alt="캡쳐한 그림" src="' + url + '"></div><div class="sub" id="shotNote" role="status">' + (ios || two ? '' : '그림을 길게 눌러 저장하세요') + '</div><div class="two">' +
    '<button class="primary second" data-shot="close">닫기</button>' + (two ? '<button class="primary second" data-shot="save">저장</button><button class="primary" data-shot="share">공유</button>' : ios ? '<button class="primary" data-shot="share">저장·공유</button>' : '') + '</div>';
  box.onclick = function (e) {
    var b = e.target.closest('[data-shot]'), v = b && b.dataset.shot, b64 = shotUrl.split(',')[1];
    if (v === 'close' || e.target === box) { box.remove(); shotUrl = ''; return; }
    if (!v) return;
    (two ? ANDROID.share(b64, v === 'save') : ios.postMessage(b64)).then(function (t) { if ($('shotNote')) $('shotNote').textContent = t || ''; },
      function () { if ($('shotNote')) $('shotNote').textContent = v === 'save' ? '저장하지 못했습니다. 공유를 눌러 주세요.' : '공유 창을 열지 못했습니다.'; });
  };
}

function tools() {
  if (SITE_PAGES[tab]) return '';
  if (tab === 'court') return '';
  if (tab === 'approve') return '';
  if (tab === 'rank') {
    if (!ready) return '<button data-act="reload">다시 시도</button>';
    var dates = {}; S.matches.forEach(function (m) { dates[m.date] = 1; });
    S.moves.forEach(function (m) { dates[m.date] = 1; });
    return '<select id="asOf" aria-label="기준일"><option value="">최신 랭킹 ▾</option>' + Object.keys(dates).sort().reverse().map(function (d) {
      return '<option' + (d === asOf ? ' selected' : '') + '>' + d + '</option>';
    }).join('') + '</select><button data-act="shot">📷 캡쳐</button><button data-act="reload">↻ 새로고침</button>';
  }
  if (tab === 'member') return ['재적', '게스트', '휴회', '탈회'].map(function (f) {
    return '<button data-act="filter" data-v="' + f + '" class="' + (f === filter ? 'on' : '') + '">' + f + '</button>';
  }).join('') + '<input id="q" placeholder="이름 검색" value="' + esc(query) + '">';
  var y = '<button data-act="year" data-v="-1" aria-label="이전 해">‹</button><b>' + year + '년</b><button data-act="year" data-v="1" aria-label="다음 해">›</button>';
  if (tab === 'book') return y;
  return '<button data-act="month" data-v="-1" aria-label="이전 달">‹</button><b>' + year + '년 ' + month + '월</b><button data-act="month" data-v="1" aria-label="다음 달">›</button>';
}

// ---------- 로그인 ----------
var ROLE = { pending: '승인 대기', member: '회원', manager: '임원', treasurer: '총무', admin: '관리자', left: '탈회' };
function accountView() {
  var u = Auth.user();
  var err = '<div class="sub warn" id="err"></div>';
  if (u) return '<div class="sum"><div class="sub">' + ROLE[u.role] + '</div><div class="big">' + esc(u.name || '이름 없음') + '</div></div>' +
    (u.role === 'pending' ? '<div class="empty sub">관리자가 승인하면 회비·장부를 볼 수 있습니다.</div>' : '') + (canApprove() ? membersView() : '') +
    '<button class="logout" data-act="logout">로그아웃</button>' +
    (leaving ? '<div class="empty sub">탈퇴하면 이 계정의 가입 정보가 지워지고 되돌릴 수 없습니다. 클럽의 회비·장부 기록은 남습니다.</div>' +
      (removing ? '<button class="logout" disabled>탈퇴 처리 중…</button>' : '<button class="logout" data-act="remove">정말 탈퇴하기</button><button class="x" data-act="stay">취소</button>') : '<button class="x leave" data-act="leave">회원 탈퇴</button>') + err;
  return '<div class="seg"><button data-act="mode" data-v="in" class="' + (signup ? '' : 'on') + '">로그인</button><button data-act="mode" data-v="up" class="' + (signup ? 'on' : '') + '">처음 가입</button></div>' +
    (signup ? '<label>이름 (해단모에 등록된 이름)</label><input id="uname" autocomplete="name">' : '') +
    '<label>아이디 (영문 소문자·숫자 4~20자)</label><input id="uid" autocapitalize="none" autocorrect="off" autocomplete="username">' +
    '<label>비밀번호 (8자 이상)</label><input id="upw" type="password" autocomplete="' + (signup ? 'new-password' : 'current-password') + '">' +
    (signup ? '<label>비밀번호 확인</label><input id="upw2" type="password" autocomplete="new-password">' : '') + err +
    '<button class="primary" data-act="submit">' + (signup ? '가입하기' : '로그인') + '</button>' +
    (Auth.canApple() ? '<button class="primary login apple" data-act="apple">\uF8FF Apple로 로그인</button>' : '') +
    (Auth.canGoogle() ? '<button class="primary login google" data-act="google">Google로 로그인</button>' : '');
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
var leaving = false, removing = false;   // 회원 탈퇴를 한 번 더 확인하는 중 · 탈퇴 처리 중
var roleDraft = {}, roleNote = '';   // 아직 저장하지 않은 권한 선택
var playerDraft = {}, dropId = null;  // 명단 연결 선택, 가입 삭제를 한 번 더 확인하는 사람
var statusDraft = {}, newP = null, rosterNote = '', busy = false;  // 회원 상태 관리
// 가입자 순서: 승인 대기(먼저 신청한 순) → 총무 → 임원 → 회원 → 탈회(가나다순). 명단과 이어진 사람은 명단 이름으로 센다
var ROLE_ORDER = ['pending', 'treasurer', 'manager', 'member', 'left'];
function byAccount(a, b) {
  function name(m) { var p = ready && playerOf(m); return p ? dn(p.name) : String(m.name || '').trim(); }
  var r = ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role);
  if (r) return r;
  var wait = a.role === 'pending' ? String(a.joinedAt || '').localeCompare(String(b.joinedAt || '')) : 0;
  return wait || name(a).localeCompare(name(b), 'ko');
}
function membersView() {
  if (!members) return '<div class="empty sub">가입자를 불러오는 중…</div>';
  var me = Auth.user().uid;
  var list = members.filter(function (m) { return m.uid !== me && m.role !== 'admin'; }).sort(byAccount);
  var choices = isAdmin() ? ['pending', 'member', 'manager', 'treasurer'] : ['pending', 'member'];
  if (!list.length) return '<div class="empty sub">' + (isAdmin() ? '아직 가입한 사람이 없습니다.' : '새 가입 신청이 없습니다.') + '</div>' + (roleNote ? '<div class="sub note">' + esc(roleNote) + '</div>' : '');
  var admin = isAdmin() && ready;
  return '<div class="sec"><span>' + (admin ? '가입자' : '가입자 권한') + '</span><span>' + list.length + '명</span></div>' + list.map(function (m) {
    var pick = roleDraft[m.uid] || m.role;
    var role = '<select class="role' + (pick !== m.role ? ' changed' : '') + '" data-uid="' + esc(m.uid) + '" aria-label="권한">' + (m.role === 'left' ? ['left'] : []).concat(choices).map(function (r) {
      return '<option value="' + r + '"' + (r === pick ? ' selected' : '') + '>' + ROLE[r] + '</option>';
    }).join('') + '</select>';
    var name = esc(m.name || '이름 없음') + offTag(m.uid in playerDraft ? { name: m.name, playerId: playerDraft[m.uid] } : m);
    if (!admin) return '<div class="row"><span class="grow">' + name + '<div class="sub">현재 ' + ROLE[m.role] + '</div></span>' + role + '</div>';
    var found = playerOf(m), chosen = m.uid in playerDraft ? playerDraft[m.uid] : m.playerId || 0;
    var link = '<select class="role who' + (m.uid in playerDraft ? ' changed' : '') + '" data-uid="' + esc(m.uid) + '" aria-label="명단의 누구인지">' +
      '<option value="0">' + (!m.playerId && found ? '명단: ' + esc(dn(found.name)) + ' (이름 같음)' : '명단: 이름으로 찾기') + '</option>' +
      roster().filter(function (p) { return !p.guest; }).map(function (p) { return '<option value="' + p.id + '"' + (p.id === chosen ? ' selected' : '') + '>명단: ' + esc(dn(p.name)) + '</option>'; }).join('') + '</select>';
    return '<div class="row acct"><span class="grow">' + name + '<div class="sub">' + esc(m.login || '아이디 확인 전') + (m.joinedAt ? ' · ' + m.joinedAt.slice(0, 10) + ' 가입' : '') + '</div></span>' + role +
      '<div class="line">' + link + (dropId === m.uid
        ? '<button class="x danger" data-act="drop" data-id="' + esc(m.uid) + '">삭제 확인</button><button class="x" data-act="dropNo">취소</button>'
        : '<button class="x" data-act="dropAsk" data-id="' + esc(m.uid) + '">가입 삭제</button>') + '</div></div>';
  }).join('') + (roleNote ? '<div class="sub note">' + esc(roleNote) + '</div>' : '') +
    (admin ? '<div class="empty sub">가입 삭제를 하면 회비·장부를 볼 수 없게 됩니다. 로그인 아이디까지 지우려면 Firebase 콘솔의 Authentication → 사용자에서 삭제하세요. 남아 있는 아이디로 다시 들어오면 승인 대기로 나타납니다.</div>' : '') +
    '<button class="primary" data-act="saveRoles"' + (Object.keys(roleDraft).length || Object.keys(playerDraft).length ? '' : ' disabled') + '>저장</button>';
}
function loadMembers() {
  loadWaiting();
  var u = Auth.user();
  if (!canApprove()) return;
  var read = u.role === 'admin' ? Auth.members() : Auth.pending().then(function (list) { return list.map(function (m) { return { uid: m.uid, name: m.name, role: 'pending', joinedAt: m.joinedAt }; }); });
  read.then(function (list) { members = list; draw(); }, function () { members = []; draw(); });
}
function titleOf(p) { return p === 'approve' && isAdmin() ? '가입자 관리' : TITLES[p]; }
function drawMe() {
  var u = Auth.user();
  $('me').hidden = !CONFIG.login;
  var n = canApprove() ? waiting.length : 0;
  $('me').innerHTML = esc(u ? (u.name || ROLE[u.role]) : '로그인') + (n ? '<span class="badge">가입 신청 ' + n + '</span>' : '');
}
// 관리자·임원에게 새 가입 신청을 알린다
function loadWaiting() {
  var u = Auth.user();
  if (!CONFIG.login || !canApprove()) { waiting = []; return; }
  Auth.pending().then(function (list) { waiting = list; if (account || tab === 'approve') drawMain(); else drawMe(); if (tab === 'member') draw(); }, function () {});
}
// 다른 곳에서 바꾼 권한이 바로 적용되게, 앱으로 돌아올 때마다 다시 읽는다
addEventListener('visibilitychange', function () {
  if (document.hidden || !CONFIG.login || !Auth.user()) return;
  Auth.resume().then(function () {
    var u = Auth.user();
    if (!u || u.role === 'pending') Store.disconnect();
    if (!canEdit()) { form = null; payForm = null; review = null; editDues = false; }
    loadWaiting(); draw(); connect();
    if (tab === 'member' && !account) loadMembers();   // 가입·명단 연결이 바뀌었을 수 있다
  }, function () { loadWaiting(); });
});

function drawMain() {
  var site = !account && !!SITE_PAGES[tab];
  $('main').hidden = site;
  if (!CONFIG.moneyOnly) Site.show(site ? tab : '');
  if (site) return;
  $('main').innerHTML = account ? accountView() : { approve: function () { return canApprove() ? membersView() : '<div class="empty">관리자와 임원만 볼 수 있습니다.</div>'; }, rank: rankView, member: memberView, dues: duesView, book: bookView, court: function () { return ''; } }[tab]();
}
function draw() {
  if (isLeft() && Store.ready()) Store.disconnect();
  if (isLeft() && !CONFIG.moneyOnly && (tab === 'dues' || tab === 'book')) tab = TABS[0][1][0];
  if (tab === 'court' && !canCourt()) tab = TABS[0][1][0];   // 로그아웃하거나 권한이 바뀌었을 때
  // '가입 승인'은 관리자·임원에게만 보인다
  var pages = groupOf(tab)[1].filter(function (p) { return p !== 'approve' || canApprove(); });
  $('title').textContent = titleOf(tab);
  $('pages').innerHTML = pages.length > 1 ? pages.map(function (p) { return '<button data-act="tab" data-v="' + p + '" class="' + (p === tab ? 'on' : '') + '">' + titleOf(p) + '</button>'; }).join('') : '';
  $('pages').hidden = pages.length < 2 || account;
  $('tools').innerHTML = tools();
  $('tools').hidden = account || !$('tools').innerHTML;
  drawMe();
  drawMain();
  movePill();
  if (window.Courts) Courts.show(tab === 'court' && !account, canBook());
  if (!CONFIG.moneyOnly) Site.show(!account && SITE_PAGES[tab] ? tab : '');   // 제목줄 높이가 정해진 뒤 자리 맞춤
}
function movePill() {
  var buttons = $('nav').querySelectorAll('button');
  buttons.forEach(function (b) { b.hidden = b.dataset.g === '코트' ? !canCourt() : b.dataset.g === '회계' && isLeft(); });   // 자리를 재기 전에
  buttons.forEach(function (b) {
    var on = groupOf(tab)[0] === b.dataset.g;
    b.className = on ? 'on' : '';
    if (on) { $('pill').style.left = (b.offsetLeft + b.offsetWidth / 2 - 34) + 'px'; $('pill').style.width = '68px'; }
  });
}
addEventListener('resize', movePill);

// ---------- 입력 ----------
function keep() { ['amount', 'date', 'memo', 'note'].forEach(function (k) { if ($(k)) form[k] = $(k).value; }); }

var actions = {
  account: function () {
    if (CONFIG.home && !Auth.user()) { location.href = CONFIG.home + '?login=club'; return false; }
    account = true; leaving = false; members = null; roleDraft = {}; playerDraft = {}; dropId = null; roleNote = ''; scrollTo(0, 0); loadMembers(); },
  saveStatus: function () {
    var draft = statusDraft, ids = Object.keys(draft);
    rosterSave(function () {
      var done = ids.map(function (id) { return setStatus(+id, draft[id] === '재적' ? '정회원' : draft[id]); });
      return done.length === 1 ? done[0] : done.length + '명의 상태를 저장했습니다.';
    });
  },
  newMember: function () { newP = { name: '', grade: 'B' }; rosterNote = ''; scrollTo(0, 0); },
  newNo: function () { newP = null; rosterNote = ''; },
  addMember: function () { var n = newP.name, g = newP.grade; rosterSave(function () { return register(n, g); }); },
  dropAsk: function (v, id, el) { dropId = el.dataset.id; },
  dropNo: function () { dropId = null; },
  drop: function (v, id, el) {
    var uid = el.dataset.id;
    Auth.drop(uid).then(function () { roleNote = '가입 정보를 지웠습니다.'; }, function (e) { roleNote = e.message; })
      .then(function () { dropId = null; delete roleDraft[uid]; delete playerDraft[uid]; loadMembers(); });
    return false;
  },
  logout: function () { Auth.logout(); Store.disconnect(); review = null; form = null; members = null; },
  apple: function () { attempt(Auth.apple); return false; },
  leave: function () { leaving = true; },
  stay: function () { leaving = false; },
  remove: function () {
    if (removing) return false;   // 두 번 눌러도 한 번만
    removing = true; draw();
    Auth.remove().then(function () { removing = leaving = false; Store.disconnect(); review = null; form = null; members = null; draw(); },
      function (e) { removing = false; draw(); var text = e && e.message || String(e); if ($('err') && !/cancel/.test(text)) $('err').textContent = text; });
    return false;
  },
  connect: function () { Auth.resume().then(connect, function () { syncNote = '연결하지 못했습니다.'; draw(); }); },
  mode: function (v) { signup = v === 'up'; },
  google: function () { attempt(Auth.google); return false; },
  submit: function () {
    var id = $('uid').value, pw = $('upw').value, name = signup ? $('uname').value : '';
    if (signup && pw !== $('upw2').value) { $('err').textContent = '비밀번호 확인이 다릅니다.'; return false; }
    attempt(function () { return signup ? Auth.signUp(id, pw, name) : Auth.signIn(id, pw); });
    return false;
  },
  saveRoles: function () {
    var changes = Object.keys(roleDraft);
    Promise.all(changes.map(function (uid) { return Auth.setRole(uid, roleDraft[uid]); }).concat(Object.keys(playerDraft).map(function (uid) { return Auth.setPlayer(uid, playerDraft[uid]); }))).then(function () {
      roleNote = '저장했습니다.';
    }, function () { roleNote = '저장하지 못한 것이 있습니다. 목록을 확인하고 다시 해 주세요.'; }).then(function () { roleDraft = {}; playerDraft = {}; loadMembers(); });
  },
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
  tab: function (v) {
    var at = v === 'dues' ? duesStart() : td().slice(0, 7);
    year = +at.slice(0, 4); month = +at.slice(5); tab = v; lastPage[groupOf(v)[0]] = v; account = false; review = null; notice = ''; editDues = false; form = null; confirmId = null; payForm = null; scrollTo(0, 0);
    if (v === 'member') loadMembers();
    if (v === 'approve') { members = null; roleDraft = {}; playerDraft = {}; dropId = null; roleNote = ''; loadMembers(); }
  },
  sort: function (v) {
    if (rankSort.c === v) rankSort.d = -rankSort.d;
    else rankSort = { c: v, d: v === 'rank' || v === 'grade' || v === 'name' ? 1 : -1 };
  },
  reload: function () { load(); Site.reload(); },
  shot: function () {
    var ds = calc(asOf || null).dates;
    try { showShot(capTable(document.querySelector('#main table'), '🎾 해단모 랭킹 · ' + (asOf || ds[ds.length - 1] || td()) + ' 기준')); } catch (e) { $('status').textContent = '캡쳐하지 못했습니다.'; }
  },
  filter: function (v) { filter = v; },
  year: function (v) { year += +v; form = null; },
  month: function (v) { month += +v; if (month < 1) { month = 12; year--; } if (month > 12) { month = 1; year++; } },
  editDues: function () { editDues = true; },
  cancelDues: function () { editDues = false; },
  setDues: function () { var v = num($('dues').value), a = num($('annual').value), o = num($('officerDues').value); if (v > 0 && a > 0 && o > 0) { Store.setDues(v, a, o); editDues = false; } },
  officer: function (v, id) { Store.toggleOfficer(id); },
  paid: function (v, id) { Store.togglePaid(ym(), id, td()); },
  pay: function () {
    var nextYear = +td().slice(0, 4) + (+td().slice(5, 7) >= 11 ? 1 : 0);   // 11·12월의 연납은 다음 해 것
    payForm = { id: 0, annual: false, year: nextYear, month: duesStart(), amount: Store.data().dues, date: td(), memo: '', note: '' };
    scrollTo(0, 0);
  },
  payKind: function (v) { keepPay(); payForm.annual = v === 'year'; payForm.amount = payForm.annual ? Store.annualOf(payForm.id) : Store.duesOf(payForm.id); },
  cancelPay: function () { payForm = null; },
  savePay: function () {
    keepPay();
    var d = Store.data(), amount = num(payForm.amount), who = S.players.filter(function (p) { return p.id === payForm.id; })[0];
    function bad(text) { $('err').textContent = text; return false; }
    if (!who) return bad('회원을 선택해 주세요.');
    if (amount <= 0 || !payForm.date || (!payForm.annual && !/^\d{4}-\d{2}$/.test(payForm.month))) return bad('금액과 날짜를 확인해 주세요.');
    if (payForm.annual) {
      if (d.entries.some(function (e) { return e.annual === payForm.year && e.member === who.id; })) return bad('이미 연납 기록이 있습니다.');
      Store.importRow('manual|' + Date.now(), { date: payForm.date, amount: amount, type: 'in', cat: '회비', memo: payForm.memo.trim() || dn(who.name), note: payForm.note.trim(), annual: payForm.year, member: who.id });
    } else {
      var on = (d.paid[payForm.month] || {})[who.id];
      if (on && (on.amount || on.annual)) return bad('이 달은 이미 납부로 되어 있습니다.');
      Store.payMonth(payForm.month, who.id, amount, payForm.date, payForm.memo.trim(), payForm.note.trim());
    }
    year = +payForm.date.slice(0, 4);   // 장부는 입금한 해를 보여 준다
    payForm = null; scrollTo(0, 0);
  },
  new: function () { form = { type: 'out', cat: '회식', amount: '', date: td(), memo: '', note: '' }; scrollTo(0, 0); },
  carry: function () { form = { carry: true }; },
  saveCarry: function () { Store.setCarry(year, num($('carry').value)); form = null; },
  type: function (v) { keep(); form.type = v; form.cat = CATS[v][0]; },
  cat: function (v) {
    keep();
    if (v !== '회비') { form.cat = v; return; }
    // 회비는 누가 몇 월분을 냈는지 고르는 화면으로 바꾼다
    var typed = form;
    form = null;
    actions.pay();
    payForm.date = typed.date; payForm.memo = typed.memo; payForm.note = typed.note;
  },
  cancel: function () { form = null; },
  save: function () {
    keep();
    var amount = num(form.amount);
    if (amount <= 0 || !form.date) { $('err').textContent = '금액과 날짜를 확인해 주세요.'; return false; }
    Store.add({ type: form.type, cat: form.cat, amount: amount, date: form.date, memo: form.memo.trim(), note: form.note.trim() });
    year = +form.date.slice(0, 4); form = null;
  },
  ask: function (v, id) { confirmId = id; },
  del: function (v, id) { Store.remove(id); confirmId = null; }
};

// 화면을 아래로 당기면 새로고침. 틀(site.html) 안에서 당긴 거리는 메시지로 받는다.
var PULL = 80, pulling = false, pullFrom = null, pullDist = 0;
// 입력하던 것이 있으면 다시 그리지 않는다
function pullBlocked() {
  return pulling || account || !!(form || payForm || review || editDues || newP) ||
    Object.keys(statusDraft).length + Object.keys(roleDraft).length + Object.keys(playerDraft).length > 0;
}
// 화면이 손가락을 따라 내려온다. 고정 버튼(.fab)은 두고 내용만 옮긴다 (app.css .pulled)
function pullShift(y, smooth) {
  var main = $('main');
  main.classList.add('pulled');
  main.classList.toggle('settle', !!smooth);
  main.style.setProperty('--pull', y + 'px');
  if (!CONFIG.moneyOnly) Site.shift(y, smooth);
}
// 당기는 동그라미: 내려온 빈자리 가운데에서, 당긴 만큼 진해지고 돌아간다
function pullMark(y, turn, smooth) {
  var el = $('pull');
  el.hidden = false;
  el.classList.toggle('settle', !!smooth);
  el.style.top = document.querySelector('header').offsetHeight + 'px';
  el.style.opacity = Math.min(1, y / 30);
  el.style.transform = 'translate(-50%,' + (y / 2 - 16) + 'px) scale(' + (.6 + .4 * Math.min(1, y / 36)) + ')';
  el.firstElementChild.style.transform = 'rotate(' + turn + 'deg)';
}
function pullRest() {
  pullShift(0, true);
  pullMark(0, 0, true);
}
// 당길수록 뻑뻑해지는 저항 (끝에서 뚝 멈추지 않는다)
function rubber(d) { var x = Math.max(0, d) * .6; return 160 * x / (160 + x); }
function pullMove(dy, end) {
  if (pullBlocked()) { if (!pulling && pullDist) { pullDist = 0; pullRest(); } return; }
  if (!end) {
    pullDist = Math.max(0, dy - 6);
    if (!pullDist && !$('main').classList.contains('pulled')) return;
    var y = rubber(pullDist);
    pullShift(y, false);
    pullMark(y, pullDist * 3, false);
    $('pull').classList.toggle('ready', pullDist >= PULL);
    return;
  }
  var go = pullDist >= PULL, moved = pullDist > 0;
  pullDist = 0;
  if (go) refreshAll(); else if (moved) pullRest();
}
function refreshAll() {
  pulling = true;
  pullShift(52, true);
  pullMark(52, 0, true);
  $('pull').classList.add('spin');
  var jobs = [load(), new Promise(function (done) { setTimeout(done, 600); })];
  if (!CONFIG.moneyOnly) Site.reload();
  var u = CONFIG.login && Auth.user();
  if (u) jobs.push(Auth.resume().then(function () { loadWaiting(); if (tab === 'approve' || tab === 'member') loadMembers(); return connect(); }));
  var finish = function () { pulling = false; $('pull').classList.remove('spin', 'ready'); pullRest(); };
  Promise.all(jobs).then(finish, finish);
}
addEventListener('touchstart', function (e) {
  pullFrom = e.touches.length === 1 && scrollY <= 0 && !e.target.closest('input,textarea,select,header,nav,#shot') ? e.touches[0] : null;
}, { passive: true });
addEventListener('touchmove', function (e) {
  if (!pullFrom) return;
  var dx = e.touches[0].clientX - pullFrom.clientX, dy = e.touches[0].clientY - pullFrom.clientY;
  pullMove(dy > Math.abs(dx) ? dy : 0);
}, { passive: true });
['touchend', 'touchcancel'].forEach(function (name) {
  addEventListener(name, function () { if (pullFrom) pullMove(0, true); pullFrom = null; }, { passive: true });
});
addEventListener('message', function (e) {
  if (e.source === $('site').contentWindow && e.data.type === 'pull') pullMove(Number(e.data.dy) || 0, !!e.data.end);
});

document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]');
  if (!el) return;
  if (actions[el.dataset.act](el.dataset.v, +el.dataset.id, el) !== false && el.dataset.act !== 'reload') draw();
});
document.addEventListener('input', function (e) {
  if (e.target.id === 'p_name') newP.name = e.target.value;
  if (e.target.id === 'q') { query = e.target.value.trim(); drawMain(); }
  if (e.target.id === 'asOf') { asOf = e.target.value; drawMain(); }
  var d = e.target.dataset;
  if (review && d.row !== undefined) review[d.row][d.k] = d.k === 'amount' ? num(e.target.value) : e.target.value;
});
document.addEventListener('change', function (e) {
  if (e.target.id === 'shots' && e.target.files.length) readShots(e.target.files);
  if (e.target.id === 'p_grade') newP.grade = e.target.value;
  if (e.target.classList.contains('status')) {
    var pid = +e.target.dataset.id;
    if (e.target.value === statusOf(P(pid))) delete statusDraft[pid]; else statusDraft[pid] = e.target.value;
    rosterNote = '';
    draw();
  } else if (e.target.classList.contains('who')) {
    var id = e.target.dataset.uid, was = (members.filter(function (m) { return m.uid === id; })[0] || {}).playerId || 0;
    if (+e.target.value === was) delete playerDraft[id]; else playerDraft[id] = +e.target.value;
    roleNote = '';
    draw();
  } else if (e.target.classList.contains('role')) {
    var uid = e.target.dataset.uid, now = (members.filter(function (m) { return m.uid === uid; })[0] || {}).role;
    if (e.target.value === now) delete roleDraft[uid]; else roleDraft[uid] = e.target.value;
    roleNote = '';
    draw();
  }
  if (e.target.id === 'payWho') {   // 임원은 금액이 다르다
    keepPay();
    payForm.amount = payForm.annual ? Store.annualOf(payForm.id) : Store.duesOf(payForm.id);
    draw();
  }
});

$('nav').insertAdjacentHTML('beforeend', TABS.map(function (t) {
  return '<button data-act="group" data-v="' + t[0] + '" data-g="' + t[0] + '"><svg viewBox="0 0 24 24">' + t[2] + '</svg>' + t[0] + '</button>';
}).join(''));
$('version').textContent = VERSION;
if (CONFIG.home) { $('home').href = CONFIG.home; $('home').hidden = false; }
if (tab === 'dues') { year = +duesStart().slice(0, 4); month = +duesStart().slice(5); }
load();
Store.onStatus(function (text) { $('status').textContent = text; if (/다시|못했/.test(text)) { notice = text; draw(); } });
if (CONFIG.login) Auth.resume().then(function () {
  checking = false;
  if (!Auth.user()) Store.disconnect();
  else if (/[?&]account=/.test(location.search)) { account = true; loadMembers(); }
  loadWaiting(); draw(); connect();
}, function () { checking = false; draw(); });
