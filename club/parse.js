// 거래 1건 상세 화면(카카오뱅크 '거래시각·거래금액·거래 후 잔액'). 그 화면이 아니면 null
function parseDetail(items) {
  function bare(it) { return it.t.replace(/\s/g, ''); }
  function cy(it) { return it.y + it.h / 2; }
  // 이름표와 같은 높이에 있는 글자 (글자 읽기에 따라 이름표와 값이 한 덩어리이기도 하다)
  function valueOf(label) {
    var head = items.filter(function (it) { return bare(it).indexOf(label) === 0; })[0];
    if (!head) return null;
    var line = items.filter(function (it) { return Math.abs(cy(it) - cy(head)) < head.h * 0.8; })
      .sort(function (a, b) { return a.x - b.x; });
    return { y: head.y, text: line.map(bare).join('').replace(label, '') };
  }
  function money(v) {
    var m = v && v.text.match(/([-−–])?(\d{1,3}(?:[,.]\d{3})+|\d+)/);
    return m ? { n: +m[2].replace(/[,.]/g, ''), minus: !!m[1] } : null;
  }
  var when = valueOf('거래시각') || valueOf('거래일시'), amount = money(valueOf('거래금액'));
  if (!when || !amount) return null;
  var d = when.text.match(/(20\d\d)[.\-\/년](\d{1,2})[.\-\/월](\d{1,2})일?(?:\([월화수목금토일]\))?(?:(\d{1,2}):(\d\d))?/);
  if (!d) return null;
  var kind = valueOf('거래구분'), balance = money(valueOf('거래후잔액'));
  kind = kind ? kind.text : '';
  // 보낸 사람(제목)은 '거래시각' 위에서 가장 큰 글자
  var title = items.filter(function (it) { return it.y > 0.04 && cy(it) < when.y && !/메모할|^\d/.test(it.t.trim()); })
    .sort(function (a, b) { return b.h - a.h; })[0];
  var out = amount.minus || /출금|결제/.test(kind) || (!!kind && !/입금|이자|캐시백/.test(kind));
  return [{
    date: d[1] + '-' + d[2].padStart(2, '0') + '-' + d[3].padStart(2, '0'),
    time: d[4] ? d[4].padStart(2, '0') + ':' + d[5] : '',
    name: title ? title.t.trim() : '', amount: amount.n, type: out ? 'out' : 'in',
    balance: balance ? balance.n : null, check: kind ? '' : '입금인지 출금인지 확인하세요'
  }];
}

// 은행 거래내역 캡처에서 읽은 글자(위치 포함)를 거래 목록으로 바꾼다.
// 목록은 위가 최신이고, 오른쪽에 금액과 그 아래 거래 후 잔액이 있다고 본다.
function parseStatement(items, today) {
  var one = parseDetail(items);
  if (one) return one;
  var DATE = /^(?:(20\d\d)\s*[.\-\/년]\s*)?(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})\s*일?(?:\s*\([월화수목금토일]\)|\s*[월화수목금토일]요일)?(?=$|\s)/;
  var TIME = /(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)/;
  var MONEY = /^(잔액\s*)?([-−–+])?\s*(\d{1,3}(?:[,.]\d{3})+|\d+)\s*원$/;
  var list = items.slice().sort(function (a, b) { return a.y - b.y || a.x - b.x; });
  var dates = [], times = [], money = [], texts = [];

  list.forEach(function (it) {
    var t = it.t.trim(), cy = it.y + it.h / 2, m;
    if ((m = t.match(MONEY)) && it.x + it.w / 2 > 0.55) {
      money.push({ v: +m[3].replace(/[,.]/g, ''), sign: m[2] ? (m[2] === '+' ? 1 : -1) : 0, bal: !!m[1], y: cy, h: it.h });
      return;
    }
    if ((m = t.match(DATE))) {
      var mo = +m[2], d = +m[3];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        var y = m[1] ? +m[1] : +today.slice(0, 4);
        var date = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        if (!m[1] && date > today) date = (y - 1) + date.slice(4);
        dates.push({ date: date, y: cy, h: it.h });
        t = t.slice(m[0].length).trim();
      }
    }
    if ((m = t.match(TIME))) {
      times.push({ time: m[1].padStart(2, '0') + ':' + m[2], y: cy });
      t = t.replace(TIME, ' ').replace(/^[\s|·]+|[\s|·]+$/g, '');
    }
    if (t && it.x < 0.6 && !/원$/.test(t)) texts.push({ t: t, y: cy, h: it.h });
  });

  var rows = [];
  for (var i = 0; i < money.length; i++) {
    var a = money[i], b = money[i + 1];
    if (a.bal) continue;
    var row = { amount: a.v, sign: a.sign, y: a.y, h: a.h, balance: null };
    if (b && b.y - a.y < a.h * 3 && !b.sign) { row.balance = b.v; i++; }
    rows.push(row);
  }

  rows.forEach(function (r, n) {
    var near = texts.filter(function (t) { return Math.abs(t.y - r.y) < r.h * 1.3; })
      .sort(function (p, q) { return Math.abs(p.y - r.y) - Math.abs(q.y - r.y); });
    r.name = near.length ? near[0].t : '';
    var time = times.filter(function (t) { return t.y > r.y - r.h && t.y < r.y + r.h * 3; })[0];
    r.time = time ? time.time : '';
    var above = dates.filter(function (d) { return d.y < r.y + r.h * 1.5; }).pop();
    r.date = above ? above.date : n > 0 ? rows[n - 1].date : '';
  });

  // 잔액으로 입금·출금을 확인한다 (다음 줄이 바로 이전 거래)
  rows.forEach(function (r, n) {
    var older = rows[n + 1];
    r.check = '';
    var sign = r.sign || 1;
    if (r.balance !== null && older && older.balance !== null) {
      if (older.balance + sign * r.amount !== r.balance) {
        if (older.balance - sign * r.amount === r.balance) sign = -sign;
        else r.check = '잔액이 맞지 않습니다. 빠진 줄이나 금액을 확인하세요';
      }
    }
    r.type = sign < 0 ? 'out' : 'in';
  });

  return rows.map(function (r) {
    return { date: r.date, time: r.time, name: r.name, amount: r.amount, type: r.type, balance: r.balance, check: r.check };
  });
}

function rowKey(r) { return [r.date, r.time, r.name, r.type, r.amount, r.balance].join('|'); }
