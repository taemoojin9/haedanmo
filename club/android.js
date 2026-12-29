// 안드로이드 앱: 아이폰과 같은 모양의 통로를 만들어 준다 (MainActivity의 AndroidBridge)
if (window.AndroidBridge) (function () {
  var waiting = {}, n = 0;
  window.androidReply = function (id, ok, value) {
    var w = waiting[id];
    delete waiting[id];
    if (w) (ok ? w[0] : w[1])(ok ? value : new Error(value));
  };
  function call(run) { return new Promise(function (ok, fail) { var id = ++n; waiting[id] = [ok, fail]; run(id); }); }
  window.APP_VERSION = AndroidBridge.version();
  window.ANDROID = { google: function () { return call(function (id) { AndroidBridge.google(id); }); } };
  window.webkit = { messageHandlers: { courts: { postMessage: function (json) { return call(function (id) { AndroidBridge.courts(id, json); }); } }, ocr: { postMessage: function (b64) { return call(function (id) { AndroidBridge.ocr(id, b64); }); } } } };
  // 송정 코트 화면은 임원용 설치 파일에만 들어 있다
  if (AndroidBridge.officer()) document.write('<script src="courts.js"><\/script>');
})();
