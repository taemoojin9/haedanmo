// 은행 거래내역 캡처에서 읽은 글자(위치 포함)를 거래 목록으로 바꾼다.
// 목록은 위가 최신이고, 오른쪽에 금액과 그 아래 거래 후 잔액이 있다고 본다.
function parseStatement(items, today) {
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
