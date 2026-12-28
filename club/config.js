// login: Firebase 콘솔에서 '이메일/비밀번호'를 켜고 규칙을 배포한 뒤 true로 바꾼다.
// googleIOSClientId: Firebase 콘솔에 아이폰 앱을 등록하면 나오는 CLIENT_ID (아이폰 앱의 구글 로그인용).
var CONFIG = {
  login: true,
  appleLogin: true,
  googleIOSClientId: '1015730562916-620im2okl213ckplqcvkmdvqpulmeq1d.apps.googleusercontent.com',
  apiKey: 'AIzaSyBCA0yIWIAAo8l6iTqZe6p6sAUuRQhdrzc',
  authDomain: 'haedanmo.firebaseapp.com',
  projectId: 'haedanmo',
  // App Store 심사용 계정(review01). 회계 화면에 가상 예시 자료만 보인다. 서버 규칙도 같은 계정을 막는다
  demoUid: 'tZivcysxakM9Qk2qWYrOc0aiT3A2'
};
CONFIG.moneyOnly = true;
CONFIG.home = '../';
window.APP_VERSION = '해단모 회계 1.0 (43) · 2026.12.29 빌드';
