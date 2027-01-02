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
  var order=S.players.filter(function(p){return !p.guest}).map(function(p){return p.id}),st={},streak={},promo={},info={},proL=[],snap={},cur=null,init=null,chg={};
  // 휴회·탈회자는 순위에서 빼고 센다. 마지막에는 현재 회원 맨 아래로 내린다(휴회, 탈회 차례)
  var off={};S.players.forEach(function(p){if(isOff(p))off[p.id]=p.status=='휴회'?1:2});
  function rkOf(id){var n=0;for(var i=0;i<order.length&&order[i]!=id;i++)if(!off[order[i]])n++;return n+1}
  init=order.slice();S.players.forEach(function(p){st[p.id]={w:0,l:0,pt:0,b:0}});S.adj.forEach(function(a){if((!asOf||a.date<=asOf)&&(!cut||a.date>=cut)&&st[a.p]){st[a.p].pt+=a.pts;st[a.p].b+=a.pts}});
  evs().filter(function(m){return !asOf||m.date<=asOf}).forEach(function(m){
    if(cur!==null&&m.date!==cur){snap[cur]=order.slice();chg={}}cur=m.date;
    if(m.mv){var i0=order.indexOf(m.p);if(i0>=0){info[m.id]={from:rkOf(m.p)};order.splice(i0,1);order.splice(Math.min(Math.max(m.to-1,0),order.length),0,m.p);info[m.id].to=rkOf(m.p);if(info[m.id].to>info[m.id].from)chg[m.p]=(chg[m.p]||0)|2}return}
    var L=P(m.l),W=P(m.w);if(!L||!W)return;
    var inS=!cut||m.date>=cut;if(inS){st[m.w].w++;st[m.l].l++}
    var gw=m.gw||W.guest,gl=m.gl||L.guest,pw=gw?0:BASE[m.lg||L.grade]+(m.fmt==6?1:0),pl=gl?0:1;
    info[m.id]={rw:gw?0:rkOf(m.w),rl:gl?0:rkOf(m.l),pw:pw,pl:pl};if(inS){st[m.w].pt+=pw;st[m.l].pt+=pl}if(gw||gl)return;
    var k=[m.w,m.l].sort().join('-'),iw=order.indexOf(m.w),il=order.indexOf(m.l);
    var s=streak[k];
    if(s&&s.w==m.w)s.c++;else streak[k]=s={w:m.w,c:1};s.mid=m.id;
    if(iw<il){if(s.c>1)s.c=1;return}
    if(s.c>=2){order.splice(iw,1);order.splice(il,0,m.w);promo[m.id]=dn(W.name)+' ↑ '+dn(L.name)+' 위로 승급 ('+rkOf(m.w)+'위)';info[m.id].pr=1;proL.push({d:m.date,w:dn(W.name),l:dn(L.name)});
      chg[m.w]=(chg[m.w]||0)|1;streak[k]=null}
  });
  if(cur!==null)snap[cur]=order.slice();Object.keys(streak).forEach(function(k){var q=streak[k];if(!q)return;var a=k.split('-').map(Number),lo2=a[0]==q.w?a[1]:a[0],iw2=order.indexOf(q.w),il2=order.indexOf(lo2);if(il2>=0&&iw2>il2&&info[q.mid])info[q.mid].pd=1});var ds=Object.keys(snap).sort(),prev=ds.length>1?snap[ds[ds.length-2]]:(ds.length==1?init:null);return{order:[0,1,2].reduce(function(a,g){return a.concat(order.filter(function(id){return (off[id]||0)==g}))},[]),raw:order,st:st,promo:promo,info:info,snap:snap,dates:ds,init:init,prev:prev,proL:proL,chg:chg,reset:!!cut}
}
// 직전 기록일과 견준 순위 변동(+ 상승, - 하락). 2승으로 오른 사람(1)과 순위 조정(월간 미참가)으로 내린 사람(2)만 센다.
// 남의 승급에 밀려 내려가거나, 남이 내려가 저절로 올라가거나, 조정으로 올린 것은 0
function rkMove(C,id,i){var pi=C.prev?C.prev.filter(function(x){return !isOff(P(x))}).indexOf(id):-1,d=pi<0?0:pi-i;return (C.chg[id]||0)&(d>0?1:2)?d:0}
function capFont(px,bold){return (bold?'700 ':'')+px+'px -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'}
function capCanvas(W,H){var k=Math.min(3,Math.max(2,window.devicePixelRatio||1));if(H*k>12000)k=12000/H;
  var cv=document.createElement('canvas');cv.width=Math.round(W*k);cv.height=Math.round(H*k);
  var x=cv.getContext('2d'),cs=getComputedStyle(document.body);x.scale(k,k);x.textBaseline='middle';
  x.fillStyle=cs.backgroundColor||'#fff';x.fillRect(0,0,W,H);x.fillStyle=cs.color||'#000';return x}
// 표를 그림으로. 칸의 배경색·글자색은 화면 그대로. list(경기 줄)가 있으면 표 아래에 이어 그린다
function capTable(table,title,list){
  if(!table)throw new Error('no table');
  var rows=table.rows,W=Math.max(Math.min(table.parentNode.clientWidth||360,820),320),pad=8,tw=W-pad*2,
    headH=26,rowH=22,titleH=30,lineH=24,tableH=titleH+headH+rowH*(rows.length-1)+pad,
    H=tableH+(list&&list.length?list.reduce(function(a,o){return a+(o.sub?18:lineH)},0)+pad:0),cols=[],sum=0,i,j;
  for(j=0;j<rows[0].cells.length;j++){var cw=rows[0].cells[j].offsetWidth||40;cols.push(cw);sum+=cw}
  cols=cols.map(function(c){return tw*c/sum});
  var x=capCanvas(W,H),y=titleH;
  x.font=capFont(15,1);x.textAlign='left';x.fillText(title,pad+2,titleH/2,tw-4);
  for(i=0;i<rows.length;i++){
    var rh=i==0?headH:rowH,cx=pad;
    for(j=0;j<rows[i].cells.length;j++){
      var cell=rows[i].cells[j],txt=cell.textContent.trim(),ccs=getComputedStyle(cell),cbg=ccs.backgroundColor,bold=i==0||j==0;
      if(cbg&&cbg!='transparent'&&cbg!='rgba(0, 0, 0, 0)'){x.fillStyle=cbg;x.fillRect(cx,y,cols[j],rh)}
      x.fillStyle=ccs.color;x.font=capFont(12,bold);
      var up=i?txt.search(/[▲▼]/):-1;
      if(up>0){
        /* "3 ▲2" 형태: 순위 숫자는 칸의 글자색, 오르내림 표시는 화면의 색으로 */
        var main=txt.slice(0,up).trim()+' ',sub=txt.slice(up),mw=x.measureText(main).width;
        x.font=capFont(10,1);var tx0=cx+(cols[j]-mw-x.measureText(sub).width)/2;
        x.textAlign='left';x.font=capFont(12,bold);x.fillText(main,tx0,y+rh/2+0.5);
        x.font=capFont(10,1);x.fillStyle=getComputedStyle(cell.querySelector('span')).color;x.fillText(sub,tx0+mw,y+rh/2+0.5);
      }else{x.textAlign='center';x.fillText(txt,cx+cols[j]/2,y+rh/2+0.5,cols[j]-4)}
      x.strokeStyle='rgba(128,128,128,.55)';x.lineWidth=0.5;x.strokeRect(cx+0.25,y+0.25,cols[j]-0.5,rh-0.5);
      cx+=cols[j];
    }
    y+=rh;
  }
  y+=pad;
  function run(a,X,Y,max){var w=0,px=12,k;
    function wd(){w=0;a.forEach(function(o){x.font=capFont(px,o.b);w+=x.measureText(o.s).width})}
    for(wd();w>max&&px>8;wd())px-=.5;
    x.textAlign='left';for(k=0;k<a.length;k++){x.font=capFont(px,a[k].b);x.fillStyle=a[k].c;x.fillText(a[k].s,X,Y);X+=x.measureText(a[k].s).width}
    return X}
  (list||[]).forEach(function(o,i){var h=o.sub?18:lineH,x1=pad+2;
    if(i&&!o.sub){x.strokeStyle='rgba(128,128,128,.3)';x.lineWidth=0.5;x.beginPath();x.moveTo(pad,y+.25);x.lineTo(W-pad,y+.25);x.stroke()}
    if(o.n.length)x1=run(o.n,x1,y+h/2+.5,70);
    x1=Math.max(pad+48,x1+8);run(o.p,x1,y+(o.sub?h/2-2:h/2+.5),W-pad-x1);y+=h});
  return x.canvas.toDataURL('image/png')}
// 대진표를 그림으로. 화면에서 옆으로 밀어야 보이는 칸까지 모두 담는다. r0: 0 승자조, 5 패자조
