// 자동 생성: tools/sync_rank.py (직접 고치지 않는다)
var S;
var SEASON='2026-12-16';
var BASE={S:5,A:4,B:3,C:2};
function P(id){return S.players.find(function(p){return p.id==id})}
function dn(n){return String(n).trim().replace(/[.\u00b7']+$/,'').trim()} function preMark(n){return ''} function pn(id){var p=P(id);return p?esc(dn(p.name))+(isOff(p)?' <span class="mu">('+p.status+')</span>':''):'?'}
function td(){var n=new Date();return n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0')+'-'+String(n.getDate()).padStart(2,'0')}
function isOff(p){return p&&(p.status=='휴회'||p.status=='탈회')}
function evs(){return S.matches.concat(S.moves.map(function(v){return{id:v.id,date:v.date,mv:1,p:v.p,to:v.to,memo:v.memo}})).sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:a.id-b.id})}
function calc(asOf){var ev0=asOf||td(),cut=(S.seasons||[SEASON]).filter(function(d){return d<=ev0}).sort().pop()||'';
  var order=S.players.filter(function(p){return !p.guest}).map(function(p){return p.id}),st={},streak={},promo={},info={},proL=[],snap={},cur=null,init=null;
  // 휴회·탈회자는 순위에서 빼고 센다. 마지막에는 현재 회원 맨 아래로 내린다(휴회, 탈회 차례)
  var off={};S.players.forEach(function(p){if(isOff(p))off[p.id]=p.status=='휴회'?1:2});
  function rkOf(id){var n=0;for(var i=0;i<order.length&&order[i]!=id;i++)if(!off[order[i]])n++;return n+1}
  init=order.slice();S.players.forEach(function(p){st[p.id]={w:0,l:0,pt:0,b:0}});S.adj.forEach(function(a){if((!asOf||a.date<=asOf)&&(!cut||a.date>=cut)&&st[a.p]){st[a.p].pt+=a.pts;st[a.p].b+=a.pts}});
  evs().filter(function(m){return !asOf||m.date<=asOf}).forEach(function(m){
    if(cur!==null&&m.date!==cur)snap[cur]=order.slice();cur=m.date;
    if(m.mv){var i0=order.indexOf(m.p);if(i0>=0){info[m.id]={from:rkOf(m.p)};order.splice(i0,1);order.splice(Math.min(Math.max(m.to-1,0),order.length),0,m.p);info[m.id].to=rkOf(m.p)}return}
    var L=P(m.l),W=P(m.w);if(!L||!W)return;
    var inS=!cut||m.date>=cut;if(inS){st[m.w].w++;st[m.l].l++}
    var gw=m.gw||W.guest,gl=m.gl||L.guest,pw=gw?0:BASE[m.lg||L.grade]+(m.fmt==6?1:0),pl=gl?0:1;
    info[m.id]={rw:gw?0:rkOf(m.w),rl:gl?0:rkOf(m.l),pw:pw,pl:pl};if(inS){st[m.w].pt+=pw;st[m.l].pt+=pl}if(gw||gl)return;
    var k=[m.w,m.l].sort().join('-'),iw=order.indexOf(m.w),il=order.indexOf(m.l);
    var s=streak[k];
    if(s&&s.w==m.w)s.c++;else streak[k]=s={w:m.w,c:1};s.mid=m.id;
    if(iw<il){if(s.c>1)s.c=1;return}
    if(s.c>=2){order.splice(iw,1);order.splice(il,0,m.w);promo[m.id]=dn(W.name)+' ↑ '+dn(L.name)+' 위로 승급 ('+rkOf(m.w)+'위)';info[m.id].pr=1;proL.push({d:m.date,w:dn(W.name),l:dn(L.name)});
      streak[k]=null}
  });
  if(cur!==null)snap[cur]=order.slice();Object.keys(streak).forEach(function(k){var q=streak[k];if(!q)return;var a=k.split('-').map(Number),lo2=a[0]==q.w?a[1]:a[0],iw2=order.indexOf(q.w),il2=order.indexOf(lo2);if(il2>=0&&iw2>il2&&info[q.mid])info[q.mid].pd=1});var ds=Object.keys(snap).sort(),prev=ds.length>1?snap[ds[ds.length-2]]:(ds.length==1?init:null);return{order:[0,1,2].reduce(function(a,g){return a.concat(order.filter(function(id){return (off[id]||0)==g}))},[]),raw:order,st:st,promo:promo,info:info,snap:snap,dates:ds,init:init,prev:prev,proL:proL,reset:!!cut}
}
