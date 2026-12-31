(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const {slide,solved,shuffle,plan,today,distance,neighbours}=TidePuzzle;
  const {say,touch,data,level}=Companion;
  const board=el('board'), tiles=el('tiles'), popup=el('popup');
  const pictures=['海风茶会','鲸落之光','初雪集市','海上花火'];
  const key='xixi.round.v1';
  const modes=document.querySelectorAll('[data-mode]');
  let round,started=null,route=[],lastMoved=0,backtracks=0,streak=0;
  let winTimer,restarts=0;
  const time=()=>round.ms+(started===null?0:performance.now()-started);
  function clock(ms){
    const s=Math.floor(ms/1000);
    return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
  }
  const seconds=ms=>(ms/1000).toFixed(2)+' 秒';
  const daily=()=>round.mode==='daily';
  const picture=()=>round.mode==='picture';
  const boardKey=()=>daily()?'xixi:daily':'xixi:'+round.n;
  const bestKey=()=>daily()?'daily':picture()?'pic'+round.pic+':'+round.n:boardKey();
  function best(){
    const b=data.best[bestKey()];
    return daily() && b?.day!==round.day ? null : b;
  }
  function saveRound(){
    try{
      if(round.done) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key,JSON.stringify({...round,ms:time()}));
    }catch{}
  }
  function stop(){
    round.ms=time();
    started=null;
  }
  function modal(title,html){
    stop();
    saveRound();
    el('title').textContent=title;
    el('content').innerHTML=html;
    if(!popup.open) popup.showModal();
    document.body.classList.add('covered');
  }
  function close(){
    popup.close();
    document.body.classList.remove('covered');
    if(!round.done && round.moves && started===null) started=performance.now();
  }
  popup.oncancel=e=>{e.preventDefault();close();};
  popup.querySelector('.close').onclick=close;
  popup.addEventListener('click',e=>{if(e.target.closest('[data-close]')) close();});
  function pause(){
    if(round.done || popup.open) return;
    modal('休息一下','<p>'+clock(time())+'　·　'+round.moves+' 步</p><button data-close class="primary">继续游戏</button>');
  }
  el('pause').onclick=pause;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden && started!==null) pause();
  });
  window.addEventListener('pagehide',saveRound);
  el('help').onclick=()=>modal('怎么玩',
    '<p>把空格旁的数字滑到空格里。从左到右、从上到下排好，右下角留空。浅绿色表示已归位。</p>'+
    '<p>支持点击、滑动、方向键和 WASD，按空格暂停。第一步开始计时，求助后本局转为练习。</p>'+
    '<p>每日挑战按北京时间零点换题。拼图通关可收藏原画。点大肥鱼的头、脸和尾巴，看看她的反应吧。</p>'+
    '<button data-close class="primary">知道啦</button>');
  el('bond').onclick=()=>modal('和大肥鱼的约定',Companion.rewards());

  function artStyle(i){
    return '--px:'+(i%2*100)+'%;--py:'+(Math.floor(i/2)*100)+'%';
  }
  const art=i=>'<div class="print" style="'+artStyle(i)+'"></div>';
  function album(){
    const choices=pictures.map((title,i)=>{
      const earned=data.album.includes(i);
      const locked=i===3 && level()<6;
      return '<button data-pic="'+i+'">'+(locked?'<div class="print lock">Lv.6</div>':art(i))+
        title+'<small>'+(locked?'好感解锁':earned?'已收藏 · 查看':'开始拼图')+'</small></button>';
    });
    modal('大肥鱼的图鉴','<div class="collection">'+choices.join('')+'</div><p>完成对应拼图，即可收藏整张立绘。</p>');
    el('content').querySelectorAll('[data-pic]').forEach(btn=>{
      const id=Number(btn.dataset.pic);
      btn.disabled=id===3 && level()<6;
      btn.onclick=()=>{
        const play=()=>request('picture',daily()?3:round.n,id);
        if(!data.album.includes(id)) return play();
        modal(pictures[id],art(id)+'<button id="return">返回图鉴</button><button id="replay" class="primary">再拼一次</button>');
        el('return').onclick=album;
        el('replay').onclick=play;
      };
    });
  }
  el('book').onclick=album;
  el('call').onclick=()=>{
    say('messy','谁在叫大肥鱼呀！我在这里！');
  };

  function place(node,pos){
    node.style.setProperty('--x',pos%round.n);
    node.style.setProperty('--y',Math.floor(pos/round.n));
  }
  function mark(v){
    const tile=el('tile'+v);
    const pos=round.a.indexOf(v);
    place(tile,pos);
    tile.classList.toggle('right',pos===v-1);
    tile.classList.remove('suggest');
  }
  function render(){
    route=[];
    lastMoved=backtracks=streak=0;
    const {n,pic,mode,a}=round;
    document.body.dataset.size=n;
    el('size').value=n;
    el('size').disabled=daily();
    modes.forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.mode===mode));
    el('steps').textContent=round.moves;
    el('time').textContent=clock(time());
    el('best').textContent=best()?clock(best().ms):'—';
    el('rank').href='../leaderboard.html?board='+boardKey()+'#boards';
    el('reset').querySelector('span').textContent=daily()?'重试':'新一局';
    el('hint').disabled=el('pause').disabled=false;
    board.style.setProperty('--n',n);
    board.classList.toggle('picture',picture());
    board.classList.remove('reveal');
    tiles.replaceChildren();
    // 新棋局直接定位空格，只有玩家实际移动时才做过渡。
    el('blank').style.transition='none';
    place(el('blank'),a.indexOf(0));
    void el('blank').offsetWidth;
    el('blank').style.transition='';
    for(let v=1;v<a.length;v++){
      const btn=document.createElement('button');
      btn.id='tile'+v;
      btn.dataset.value=v;
      btn.setAttribute('aria-label','移动 '+v);
      const tile=document.createElement('span');
      tile.className='tile';
      if(picture()){
        const x=(pic%2*n+(v-1)%n)/(2*n-1);
        const y=(Math.floor(pic/2)*n+Math.floor((v-1)/n))/(2*n-1);
        tile.style.cssText='--px:'+x*100+'%;--py:'+y*100+'%;--scale:'+n*200+'%';
        tile.innerHTML='<em>'+v+'</em>';
      }else tile.textContent=v;
      btn.append(tile);
      tiles.append(btn);
      mark(v);
    }
    info();
  }
  function info(){
    const note=round.practice?'练习局 · 不计榜':daily()?round.day+' · 今日同题':
      picture()?pictures[round.pic]:'按顺序排列数字，右下角留空';
    el('info').innerHTML=note+(picture()?'　<button id="choose">选择插画</button>':'');
    if(picture()) el('choose').onclick=album;
  }
  function begin(mode,n,pic=0){
    clearTimeout(winTimer);
    const day=today();
    if(mode==='daily') n=4;
    const seed=mode==='daily'?Number(day.replaceAll('-','')):undefined;
    round={a:shuffle(n,seed),mode,n,pic,day,moves:0,ms:0,practice:false,done:false};
    started=null;
    close();
    render();
    saveRound();
    say('greet',++restarts>=3?'这次一定行！我陪你慢慢来。':mode==='picture'?'这张照片，就拜托你拼好啦！':
      daily()?'今天的题目，大家都一样哦。':round.a[0]===1?'1 已经到家啦，接着排第一行吧。':'先把 1 送到左上角吧！');
  }
  function request(mode,n,pic=0){
    if(!round.moves || round.done) return begin(mode,n,pic);
    modal('开始新一局？','<p>当前棋局的进度会被替换。</p><button data-close>继续这局</button><button id="confirm" class="primary">确定</button>');
    el('confirm').onclick=()=>begin(mode,n,pic);
  }
  for(const btn of modes) btn.onclick=()=>{
    const mode=btn.dataset.mode;
    if(mode==='picture') return album();
    if(mode!==round.mode) request(mode,round.n);
  };
  el('size').onchange=e=>{
    const n=Number(e.target.value);
    el('size').value=round.n;
    el('size').blur();
    request(round.mode,n,round.pic);
  };
  el('reset').onclick=()=>request(round.mode,round.n,round.pic);

  function finish(){
    stop();
    round.done=true;
    saveRound();
    el('time').textContent=clock(round.ms);
    el('hint').disabled=el('pause').disabled=true;
    const expired=daily() && today()!==round.day;
    const eligible=!round.practice && !expired;
    const ms=Math.max(1,Math.round(round.ms));
    const old=best();
    const record=eligible && (!old || ms<old.ms);
    if(eligible){
      data.best[bestKey()]={ms:record?ms:old.ms,steps:Math.min(old?.steps??Infinity,round.moves),day:round.day};
      el('best').textContent=clock(best().ms);
    }
    const reward=Companion.win(round.n,round.mode,round.day,round.pic,record);
    el('info').textContent='通关！'+seconds(ms)+' · '+round.moves+' 步';
    if(picture()){
      board.style.setProperty('--px',round.pic%2*100+'%');
      board.style.setProperty('--py',Math.floor(round.pic/2)*100+'%');
      board.classList.add('reveal');
    }
    const rank=eligible && !picture();
    const receipt=document.createElement('p');
    receipt.id='rank-note';
    // 结算时立即记录，避免玩家在庆祝动画中切换关卡导致成绩丢失。
    if(rank) void window.Arcade.record(boardKey(),ms,daily()?{day:round.day}:{},receipt);
    winTimer=setTimeout(()=>{
      modal(record?'刷新纪录！':'拼好啦！',
        (picture()?art(round.pic):'')+'<p>'+seconds(ms)+'　·　'+round.moves+' 步</p><p>'+reward+'</p>'+
        '<p id="rank-note">'+(expired?'已跨日，不计入今日榜':round.practice?'练习完成，不计入竞速榜':picture()?'已收藏「'+pictures[round.pic]+'」':'')+'</p>'+
        '<button data-close>回到海边</button><button class="primary" id="again">再来一局</button>');
      el('again').onclick=()=>begin(round.mode,round.n,round.pic);
      if(rank) el('rank-note').replaceWith(receipt);
    },950);
  }
  function move(v){
    if(round.done || popup.open || !v) return;
    if(!slide(round.a,v)) return;
    if(started===null) started=performance.now();
    touch();
    restarts=0;
    round.moves++;
    if(route[0]===v) route.shift(); else route=[];
    tiles.querySelector('.suggest')?.classList.remove('suggest');
    place(el('blank'),round.a.indexOf(0));
    mark(v);
    const moving=el('tile'+v);
    moving.classList.add('ripple');
    setTimeout(()=>moving.classList.remove('ripple'),380);
    el('steps').textContent=round.moves;
    if(solved(round.a)) return finish();
    saveRound();
    backtracks=v===lastMoved?backtracks+1:0;
    lastMoved=v;
    streak=round.a[v-1]===v?streak+1:0;
    if(backtracks===3) say('think','咦，我们是不是刚刚来过这里？',false);
    else if(distance(round.a)<=3) say('cheer','就快好啦！最后几步！',false);
    else if(streak===2) say('cheer','两块都到家啦！',false);
    else if(round.moves===1) say('greet','出发！我来帮你看着时间。',false);
  }
  function hint(){
    round.practice=true;
    info();
    saveRound();
    if(!route.length) route=plan(round.a);
    const next=route[0];
    el('tile'+next).classList.add('suggest');
    say('guide','试试把 '+next+' 移进空格里吧。');
  }
  el('hint').onclick=()=>{
    if(round.practice) return hint();
    modal('要听大肥鱼的提示吗？','<p>提示会标出建议移动的数字。本局将转为练习，保留通关奖励，不更新纪录或排行榜。</p><button data-close>自己想想</button><button id="ask" class="primary">看看提示</button>');
    el('ask').onclick=()=>{close();hint();};
  };
  el('best').parentElement.onclick=()=>{
    const b=best();
    modal('本机最佳',b?'<p>最快 '+seconds(b.ms)+' · 最少 '+b.steps+' 步</p>':'<p>独立完成一局，即可留下纪录。</p>');
  };
  function directional(dx,dy){
    const {n,a}=round;
    const hole=a.indexOf(0);
    const i=hole-dy*n-dx;
    if(neighbours(hole,n).includes(i)) move(a[i]);
  }
  const directions={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0],
    w:[0,-1],s:[0,1],a:[-1,0],d:[1,0]};
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey || e.target.tagName==='SELECT') return;
    if(e.code==='Space' && (!popup.open || el('title').textContent==='休息一下')){
      e.preventDefault();
      if(!e.repeat) popup.open?close():pause();
      return;
    }
    if(popup.open) return;
    const d=directions[e.key]||directions[e.key.toLowerCase()];
    if(d){e.preventDefault();directional(...d);}
  });
  let drag;
  board.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0) return;
    const btn=e.target.closest('[data-value]');
    if(!btn) return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,v:Number(btn.dataset.value)};
    btn.setPointerCapture(e.pointerId);
  };
  board.onpointercancel=()=>{drag=null;};
  board.onpointerup=e=>{
    if(e.pointerId!==drag?.id) return;
    const {x,y,v}=drag;
    drag=null;
    const dx=e.clientX-x,dy=e.clientY-y;
    if(Math.max(Math.abs(dx),Math.abs(dy))<12) return move(v);
    const offset=Math.abs(dx)>Math.abs(dy)?Math.sign(dx):Math.sign(dy)*round.n;
    if(round.a.indexOf(v)+offset===round.a.indexOf(0)) move(v);
  };
  tiles.onclick=e=>{if(!e.detail) move(Number(e.target.closest('[data-value]')?.dataset.value));};
  for(let i=0;i<22;i++){
    const b=document.createElement('i');
    b.style.cssText='width:'+(6+i%7*3)+'px;left:'+(i*37%100)+'%;animation-delay:-'+(i*3.23)+'s;animation-duration:'+(11+i%10)+'s';
    el('water').append(b);
  }
  setInterval(()=>{if(started!==null) el('time').textContent=clock(time());},200);
  let saved;
  try{saved=JSON.parse(sessionStorage.getItem(key));}catch{}
  const target=new URLSearchParams(location.search).get('mode');
  const sameTarget=!target || (target==='daily'?saved?.mode==='daily':saved?.mode==='classic' && Number(target)===saved.n);
  if(sameTarget && saved?.moves && (!saved.day || saved.day===today() || saved.mode!=='daily') &&
      [3,4,5].includes(saved.n) && saved.a?.length===saved.n**2 && TidePuzzle.goal(saved.n).every(v=>saved.a.includes(v))){
    round=saved;
    render();
    say('greet','欢迎回来！我把棋盘留好啦。');
    pause();
  }else if(target==='daily') begin('daily',4);
  else begin('classic',['3','4','5'].includes(target)?Number(target):4);
})();
