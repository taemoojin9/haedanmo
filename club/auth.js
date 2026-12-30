// 로그인: Firebase 기본 기능만 쓴다(서버 없음, 무료 요금제).
// 아이디 가입은 Firebase의 이메일/비밀번호를 쓰고, 아이디 뒤에 내부용 주소를 붙인다.
var Auth = (function () {
  var KEY = 'haedanmo-club-auth', DOMAIN = '@id.haedanmo.invalid';
  var IDP = 'https://identitytoolkit.googleapis.com/v1/accounts:';
  var native = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.login;
  var user = null; // { uid, name, role }
  var token = '', expires = 0;
  var BASE = 'https://firestore.googleapis.com/v1/projects/' + CONFIG.projectId + '/databases/(default)/documents/';
  var ADMIN = 'taemoojin9@gmail.com'; // 화면 표시용. 실제 권한은 저장 규칙이 정한다
  try { user = (JSON.parse(localStorage.getItem(KEY)) || {}).user || null; } catch (e) {}

  var MESSAGES = {
    EMAIL_EXISTS: '이미 있는 아이디입니다.',
    INVALID_LOGIN_CREDENTIALS: '아이디나 비밀번호가 맞지 않습니다.',
    TOO_MANY_ATTEMPTS_TRY_LATER: '시도가 많았습니다. 잠시 뒤에 해 주세요.',
    OPERATION_NOT_ALLOWED: '아직 가입을 받지 않습니다.',
    WEAK_PASSWORD: '비밀번호를 8자 이상으로 해 주세요.'
  };

  async function post(url, body, type) {
    var r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': type || 'application/json' },
      body: type ? new URLSearchParams(body).toString() : JSON.stringify(body)
    });
    var j = await r.json();
    if (!r.ok) {
      var code = String(j.error && j.error.message || r.status).split(' ')[0];
      throw new Error(MESSAGES[code] || '로그인하지 못했습니다.');
    }
    return j;
  }
  function claims(idToken) {
    var b = atob(idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(b, function (c) { return c.charCodeAt(0); })));
  }

  // users/{uid}를 읽고, 처음이면 '승인 대기'로 만든다
  async function profile(idToken, refreshToken, name) {
    var c = claims(idToken), uid = c.user_id;
    token = idToken; expires = Date.now() + 50 * 60 * 1000;
    var base = BASE + 'users';
    var headers = { Authorization: 'Bearer ' + idToken, 'Content-Type': 'application/json' };
    var r = await fetch(base + '/' + encodeURIComponent(uid), { headers: headers });
    if (r.status === 404) {
      r = await fetch(base + '?documentId=' + encodeURIComponent(uid), {
        method: 'POST', headers: headers,
        body: JSON.stringify({ fields: { name: { stringValue: name || claims(idToken).name || '' }, role: { stringValue: 'pending' } } })
      });
    }
    if (!r.ok) throw new Error('회원 정보를 읽지 못했습니다.');
    var f = (await r.json()).fields || {};
    user = { uid: uid, name: f.name && f.name.stringValue || '', role: f.role && f.role.stringValue || 'pending', playerId: f.playerId ? +f.playerId.integerValue : null };
    if (c.email === ADMIN && c.email_verified) user.role = 'admin';
    localStorage.setItem(KEY, JSON.stringify({ refresh: refreshToken, user: user }));
    // 관리자가 아이디를 알아볼 수 있게 남긴다 (관리자만 읽는 곳). 실패해도 로그인은 된다
    if (c.email) fetch(BASE + 'accounts/' + encodeURIComponent(uid), {
      method: 'PATCH', headers: headers,
      body: JSON.stringify({ fields: { email: { stringValue: c.email }, provider: { stringValue: c.firebase && c.firebase.sign_in_provider || '' } } })
    }).catch(function () {});
  }

  function emailOf(id) {
    id = String(id).trim().toLowerCase();
    if (!/^[a-z0-9_.]{4,20}$/.test(id) || /^\.|\.$|\.\./.test(id)) throw new Error('아이디는 영문 소문자·숫자 4~20자입니다.');
    return id + DOMAIN;
  }

  // ---------- 구글 ----------
  function random() {
    return Array.from(crypto.getRandomValues(new Uint8Array(32)), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  // 아이폰: 시스템 로그인 창 + PKCE (앱 안 웹 화면에서는 구글이 로그인을 막는다)
  async function googleNative() {
    var scheme = CONFIG.googleIOSClientId.split('.').reverse().join('.');
    var redirect = scheme + ':/oauth', verifier = random(), state = random();
    var hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    var challenge = btoa(String.fromCharCode.apply(null, new Uint8Array(hash))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    var back = await native.postMessage({
      scheme: scheme,
      url: 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
        client_id: CONFIG.googleIOSClientId, redirect_uri: redirect, response_type: 'code',
        scope: 'openid email profile', code_challenge: challenge, code_challenge_method: 'S256', state: state
      })
    });
    var q = new URL(back).searchParams;
    if (q.get('state') !== state || !q.get('code')) throw new Error('cancel');
    var t = await post('https://oauth2.googleapis.com/token', {
      client_id: CONFIG.googleIOSClientId, code: q.get('code'), code_verifier: verifier,
      redirect_uri: redirect, grant_type: 'authorization_code'
    }, 'application/x-www-form-urlencoded');
    var f = await post(IDP + 'signInWithIdp?key=' + CONFIG.apiKey,
      { postBody: 'id_token=' + t.id_token + '&providerId=google.com', requestUri: 'http://localhost', returnSecureToken: true });
    await profile(f.idToken, f.refreshToken, f.displayName);
  }
  // 안드로이드: 기기의 Google 계정 선택창에서 ID 토큰을 받는다
  async function googleAndroid() {
    var idToken = await window.ANDROID.google();
    var f = await post(IDP + 'signInWithIdp?key=' + CONFIG.apiKey,
      { postBody: 'id_token=' + idToken + '&providerId=google.com', requestUri: 'http://localhost', returnSecureToken: true });
    await profile(f.idToken, f.refreshToken, f.displayName);
  }
  // ---------- Apple (아이폰 앱) ----------
  // 시스템 창에서 받은 토큰으로 로그인. 이름은 Apple이 처음 한 번만 알려 준다
  async function askApple(nonce) {
    var hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
    var hex = Array.from(new Uint8Array(hash), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    return JSON.parse(await native.postMessage({ apple: hex }));
  }
  async function appleNative() {
    var nonce = random(), a = await askApple(nonce);
    var f = await post(IDP + 'signInWithIdp?key=' + CONFIG.apiKey,
      { postBody: 'id_token=' + a.token + '&providerId=apple.com&nonce=' + nonce, requestUri: 'http://localhost', returnSecureToken: true });
    await profile(f.idToken, f.refreshToken, a.name || f.displayName);
  }
  // ---------- 회원 탈퇴 ----------
  // 가입 정보(users 문서)를 먼저 지우고 로그인 계정을 지운다. Apple 계정은 연결도 끊는다
  async function remove() {
    if (!(await refresh())) throw new Error('다시 로그인한 뒤 해 주세요.');
    var c = claims(token);
    if (native && c.firebase && c.firebase.sign_in_provider === 'apple.com') {
      var a = await askApple(random());
      await post('https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=' + CONFIG.apiKey,
        { providerId: 'apple.com', tokenType: 'CODE', token: a.code, idToken: token });
    }
    await fetch(BASE + 'accounts/' + encodeURIComponent(user.uid), { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
    var r = await fetch(BASE + 'users/' + encodeURIComponent(user.uid), { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) throw new Error('탈퇴하지 못했습니다. 연결을 확인해 주세요.');
    await post(IDP + 'delete?key=' + CONFIG.apiKey, { idToken: token });
  }

  // 웹: Firebase 팝업. 누를 때 바로 열 수 있게 미리 불러 둔다
  function loadSdk() {
    return ['app', 'auth'].reduce(function (chain, part) {
      return chain.then(function () {
        return new Promise(function (ok, fail) {
          var s = document.createElement('script');
          s.src = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-' + part + '-compat.js';
          s.onload = ok; s.onerror = fail;
          document.head.appendChild(s);
        });
      });
    }, Promise.resolve()).then(function () { firebase.initializeApp({ apiKey: CONFIG.apiKey, authDomain: CONFIG.authDomain, projectId: CONFIG.projectId }); });
  }
  var sdk = CONFIG.login && !native && !window.ANDROID ? loadSdk() : null;
  if (sdk) sdk.catch(function () {});
  // 홈페이지(club/)에서는 홈페이지의 로그인을 그대로 쓴다
  async function homeSession() {
    await sdk;
    return new Promise(function (ok) { var stop = firebase.auth().onAuthStateChanged(function (u) { setTimeout(function () { stop(); }); ok(u); }); });
  }
  async function googleWeb() {
    if (!window.firebase || !firebase.apps.length) throw new Error('잠시 뒤에 다시 눌러 주세요.');
    var r = await firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider());
    await profile(await r.user.getIdToken(), r.user.refreshToken, r.user.displayName);
  }

  async function refresh() {
    if (CONFIG.home) {
      var u = await homeSession();
      if (!u) { user = null; token = ''; expires = 0; localStorage.removeItem(KEY); return false; }
      await profile(await u.getIdToken(true), u.refreshToken, u.displayName);
      return true;
    }
    var s = {};
    try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
    if (!s.refresh) return false;
    var t = await post('https://securetoken.googleapis.com/v1/token?key=' + CONFIG.apiKey,
      { grant_type: 'refresh_token', refresh_token: s.refresh }, 'application/x-www-form-urlencoded');
    await profile(t.id_token, t.refresh_token);
    return true;
  }
  // 로그인한 사람의 권한으로 저장소를 부른다
  async function api(path, method, body) {
    if (Date.now() > expires && !(await refresh())) throw new Error('로그인이 필요합니다.');
    return fetch(path.charAt(0) === ':' ? BASE.slice(0, -1) + path : BASE + path, {
      method: method || 'GET', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
  }

  return {
    api: api,
    // 승인 대기 중인 신청 (관리자·임원만 읽을 수 있다)
    pending: async function () {
      var r = await api(':runQuery', 'POST', { structuredQuery: { from: [{ collectionId: 'users' }],
        where: { fieldFilter: { field: { fieldPath: 'role' }, op: 'EQUAL', value: { stringValue: 'pending' } } } } });
      if (!r.ok) throw new Error('가입 신청을 읽지 못했습니다.');
      return (await r.json()).filter(function (x) { return x.document; }).map(function (x) {
        var f = x.document.fields || {};
        return { uid: x.document.name.split('/').pop(), name: f.name && f.name.stringValue || '', joinedAt: x.document.createTime || '' };
      }).filter(function (m) { return !user || m.uid !== user.uid; });
    },
    members: async function () {
      var r = await api('users?pageSize=300');
      if (!r.ok) throw new Error('가입자 목록을 읽지 못했습니다.');
      var accounts = {};
      var a = await api('accounts?pageSize=300');
      if (a.ok) ((await a.json()).documents || []).forEach(function (d) { accounts[d.name.split('/').pop()] = d.fields || {}; });
      return ((await r.json()).documents || []).map(function (d) {
        var f = d.fields || {}, uid = d.name.split('/').pop(), acc = accounts[uid] || {};
        var email = acc.email && acc.email.stringValue || '', provider = acc.provider && acc.provider.stringValue || '';
        return { uid: uid, name: f.name && f.name.stringValue || '', role: f.role && f.role.stringValue || 'pending',
          playerId: f.playerId ? +f.playerId.integerValue : null, joinedAt: d.createTime || '',
          login: !email ? '' : email.slice(-DOMAIN.length) === DOMAIN ? '아이디 ' + email.slice(0, -DOMAIN.length)
            : (provider === 'apple.com' ? 'Apple ' : provider === 'google.com' ? 'Google ' : '') + email };
      });
    },
    // 명단의 누구인지 직접 지정 (빈 값이면 이름으로 찾는다)
    setPlayer: async function (uid, playerId) {
      var r = await api('users/' + encodeURIComponent(uid) + '?updateMask.fieldPaths=playerId', 'PATCH',
        { fields: playerId ? { playerId: { integerValue: String(playerId) } } : {} });
      if (!r.ok) throw new Error('바꾸지 못했습니다.');
    },
    // 탈회: 가입 정보를 지운다. 로그인 아이디는 Firebase 콘솔에서 지운다
    drop: async function (uid) {
      await api('accounts/' + encodeURIComponent(uid), 'DELETE');
      var r = await api('users/' + encodeURIComponent(uid), 'DELETE');
      if (!r.ok) throw new Error('지우지 못했습니다.');
    },
    setRole: async function (uid, role) {
      var r = await api('users/' + encodeURIComponent(uid) + '?updateMask.fieldPaths=role', 'PATCH', { fields: { role: { stringValue: role } } });
      if (!r.ok) throw new Error('바꾸지 못했습니다.');
    },
    user: function () { return user; },
    canGoogle: function () { return !native || !!CONFIG.googleIOSClientId; },
    logout: function () { user = null; token = ''; expires = 0; localStorage.removeItem(KEY); if (window.firebase && firebase.apps.length) firebase.auth().signOut(); },
    google: function () { return window.ANDROID ? googleAndroid() : native ? googleNative() : googleWeb(); },
    canApple: function () { return !!native && !!CONFIG.appleLogin; },
    apple: appleNative,
    remove: async function () { await remove(); this.logout(); },
    signIn: async function (id, password) {
      var t = await post(IDP + 'signInWithPassword?key=' + CONFIG.apiKey, { email: emailOf(id), password: password, returnSecureToken: true });
      await profile(t.idToken, t.refreshToken, t.displayName);
    },
    signUp: async function (id, password, name) {
      var email = emailOf(id);
      if (password.length < 8) throw new Error(MESSAGES.WEAK_PASSWORD);
      if (!name.trim()) throw new Error('이름을 적어 주세요.');
      var t = await post(IDP + 'signUp?key=' + CONFIG.apiKey, { email: email, password: password, returnSecureToken: true });
      await profile(t.idToken, t.refreshToken, name.trim());
    },
    // 앱을 열 때 권한을 새로 읽는다
    resume: refresh
  };
})();
