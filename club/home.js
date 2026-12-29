var SITE_TABS=[['intro','소개'],['sihap','시합날'],['award','입상'],['rank','랭킹'],['rule','규정'],['imp','입력'],['adj','점수 추가'],['log','기록'],['per','개인기록'],['h2h','상대전적'],['trn','대진표'],['abs','월별 미참가'],['pl','선수등록'],['acct','회계'],['join','가입 승인'],['bk','백업']],SITE_RO=['intro','sihap','award','rank','rule','acct','log','h2h','per','trn'];
// 홈페이지의 '회계' 탭처럼 보이게 한다: 같은 제목줄과 윗줄 탭, 회비·장부는 그 아래
(function () {
  var header = document.querySelector('header'), title = document.createElement('h1'), site = document.createElement('div');
  title.className = 'hp-title';
  title.textContent = '🎾 해단모 ';
  title.appendChild($('status'));
  title.appendChild($('me'));
  site.className = 'hp-tabs';
  header.insertBefore(title, header.firstChild);
  header.insertBefore(site, title.nextSibling);
  header.insertBefore($('nav'), site.nextSibling);
  function tabs() {
    var u = Auth.user(), admin = !!u && u.role === 'admin', boss = admin || !!u && (u.role === 'manager' || u.role === 'treasurer');
    var list = SITE_TABS.filter(function (t) { return t[0] === 'acct' ? !!u : admin || (boss && t[0] === 'join') || SITE_RO.indexOf(t[0]) >= 0; });
    var here = account ? 'join' : 'acct';
    $('nav').hidden = account;   // 가입 승인 화면에는 회비·장부 단추가 필요 없다
    var html = list.map(function (t) {
      var on = t[0] === here ? ' class="on"' : '';
      if (t[0] === 'acct') return '<a' + on + ' href="./">' + t[1] + '</a>';
      if (t[0] === 'join') return '<a' + on + ' href="./?account=1">' + t[1] + '</a>';
      return '<a href="' + CONFIG.home + '#' + t[0] + '">' + t[1] + '</a>';
    }).join('');
    if (site.innerHTML !== html) {
      site.innerHTML = html;
      var on = site.querySelector('.on');
      if (on) site.scrollLeft = on.offsetLeft - site.clientWidth / 2;
    }
  }
  tabs();
  var watch = new MutationObserver(tabs);
  watch.observe($('me'), { childList: true, subtree: true, characterData: true });
  watch.observe($('main'), { childList: true });
})();
// 아이폰은 16px보다 작은 선택칸을 누르면 화면이 확대되므로 자동 확대를 막는다
if (/iPhone|iPad/.test(navigator.userAgent)) document.querySelector('meta[name=viewport]').content += ',maximum-scale=1';
