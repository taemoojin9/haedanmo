// login: Firebase 콘솔에서 '이메일/비밀번호'를 켜고 규칙을 배포한 뒤 true로 바꾼다.
// googleIOSClientId: Firebase 콘솔에 아이폰 앱을 등록하면 나오는 CLIENT_ID (아이폰 앱의 구글 로그인용).
var CONFIG = {
  login: true,
  appleLogin: true,
  googleIOSClientId: '1015730562916-620im2okl213ckplqcvkmdvqpulmeq1d.apps.googleusercontent.com',
  apiKey: 'AIzaSyBCA0yIWIAAo8l6iTqZe6p6sAUuRQhdrzc',
  authDomain: 'haedanmo.firebaseapp.com',
  projectId: 'haedanmo'
};
CONFIG.moneyOnly = true;
CONFIG.home = '../';
window.APP_VERSION = '해단모 회계 1.0 (40) · 2026.12.28 빌드';
