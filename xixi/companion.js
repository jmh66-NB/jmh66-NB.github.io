const Companion = (() => {
  'use strict';
  const el = id=>document.getElementById(id);
  const sprite=el('sprite');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const thresholds=[0,4,10,20,34,52];
  const gifts=['初次见面 · 海风女仆装','熟悉 · 摸头新反应','朋友 · 喂小鱼干','好朋友 · 铁盆防御','亲密伙伴 · 冬日鲸鱼装','最佳搭档 · 花火祭与星潮'];
  const key='xixi.companion.v1';
  let data={xp:0,food:0,winter:false,album:[],best:{},daily:'',wins:0};
  try {Object.assign(data,JSON.parse(localStorage.getItem(key)));} catch {}
  const level=()=>thresholds.filter(t=>data.xp>=t).length;
  function save(){
    const lv=level();
    el('level').textContent='好感 Lv.'+lv;
    el('xp').textContent=lv===6?'满级':data.xp+' / '+thresholds[lv];
    el('fill').style.width=(lv===6?100:100*(data.xp-thresholds[lv-1])/(thresholds[lv]-thresholds[lv-1]))+'%';
    el('food').textContent=data.food;
    sprite.classList.toggle('snow',data.winter);
    document.body.classList.toggle('glow',lv===6);
    try {localStorage.setItem(key,JSON.stringify(data));}
    catch {el('xp').textContent='仅本次有效';}
  }

  // 每套服装使用 32 张独立关键姿势。数字依次是图格、停留毫秒数和跳跃高度。
  const actions={
    greet:[[2,180],[3,290],[2,170],[3,400],[2,140]],
    cheer:[[4,190],[5,180],[4,160],[5,350]],
    leap:[[28,130],[29,95],[6,100],[7,110,5],[30,180,10],[7,130,5],[29,100],[4,90],[5,140],[31,520]],
    pet:[[1,125],[20,160],[8,350],[20,125],[21,520]],
    pout:[[11,135],[23,240],[9,660]],
    messy:[[23,130],[22,910],[9,250]],
    think:[[24,240],[10,830]],
    guide:[[24,170],[25,280],[26,160],[27,1300],[26,160]],
    splash:[[11,150,3],[16,260],[18,100],[17,180],[18,120],[19,540]],
    snack:[[12,450],[13,360],[12,180],[13,450],[5,480]],
    sleep:[[1,360],[14,9000]],
    armor:[[23,210],[22,190],[6,170],[15,2200]],
    blink:[[1,145]],
  };
  const sheets=['maid','snow','maidPlus','snowPlus'].map(name=>{
    const image=new Image();
    image.src='assets/'+name+'.webp';
    return image;
  });
  let frameTimer,quietUntil=0,lastTouch=Date.now(),lastPat=0,patCount=0;
  function pose(i,y=0){
    const base=data.winter?1:0;
    const image=sheets[base+(i>=16?2:0)];
    if(image.naturalWidth) sprite.style.backgroundImage='url("'+image.src+'")';
    else {sprite.style.backgroundImage='';i=0;}
    i%=16;
    sprite.style.backgroundPosition=(i%4*100/3)+'% '+(Math.floor(i/4)*100/3)+'%';
    sprite.style.translate='0 '+(reduced?0:-y)+'%';
    sprite.dataset.frame=i;
  }
  function animate(name){
    clearTimeout(frameTimer);
    sprite.dataset.action=name;
    const frames=actions[name];
    let k=0;
    function step(){
      if(k===frames.length) {pose(0);sprite.dataset.action='idle';return;}
      const [i,delay,y]=frames[k++];
      pose(i,y);
      frameTimer=setTimeout(step,delay);
    }
    step();
  }
  function say(action,text,force=true){
    if(!force && Date.now()<quietUntil) return;
    quietUntil=Date.now()+5500;
    lastTouch=Date.now();
    el('say').textContent=text;
    animate(action);
  }
  function burst(target,symbol,count){
    if(reduced) return;
    for(let i=0;i<count;i++){
      const part=document.createElement('i');
      part.textContent=symbol;
      part.style.left=(12+Math.random()*76)+'%';
      part.style.top=(15+Math.random()*65)+'%';
      part.style.setProperty('--drift',Math.round(Math.random()*80-40)+'px');
      part.style.animationDelay=Math.random()*.3+'s';
      target.append(part);
      setTimeout(()=>part.remove(),1500);
    }
  }
  function touch(){
    lastTouch=Date.now();
    if(sprite.dataset.action==='sleep') say('greet','我醒着呢！刚刚只是在闭眼想下一步。');
  }
  setInterval(()=>{
    if(document.hidden || el('popup').open) return;
    if(Date.now()-lastTouch>45000) say('sleep','呼噜……拼好记得叫醒我哦。');
    else if(sprite.dataset.action==='idle' && !reduced) animate('blink');
  },3900);
  function pet(){
    const now=Date.now();
    patCount=now-lastPat<4500?patCount+1:1;
    lastPat=now;
    if(patCount>=10 && level()>=4){
      say('armor','锵！铁盆防御，摸不到啦！');
      patCount=0;
    }else if(patCount>=5) say('messy','呜……呆毛都被你摸弯啦！');
    else if(patCount>=3 || level()>=2) say('pet','嘿嘿……再摸一下嘛。');
    else say('think','嗯？你在找我的呆毛吗？');
    burst(el('effects'),'♥',3);
  }
  el('pet').onclick=el('pat').onclick=pet;
  el('cheek').onclick=()=>say('pout','再戳就要变成河豚啦！');
  el('tail').onclick=()=>{
    say('splash','哇！那里很痒的！');
    burst(el('effects'),'🫧',5);
  };
  el('feed').onclick=()=>{
    if(level()<3) return say('think','好感达到 Lv.3 就能一起吃小鱼干啦。');
    if(!data.food) return say('pout','小鱼干吃光了，一起再拼一局吧！');
    data.food--;
    data.xp+=2;
    save();
    say('snack','啊呜……还想再来一条！好感 +2');
    burst(el('effects'),'♥',6);
  };
  el('change').onclick=()=>{
    if(level()<5) return say('think','冬日鲸鱼装要到好感 Lv.5 才能穿哦。');
    data.winter=!data.winter;
    save();
    say('greet',data.winter?'暖呼呼的，像被小鲸鱼抱住了。':'换好啦，今天的海风很舒服呢！');
  };

  function win(n,mode,day,pic,record){
    const before=level();
    const reward=mode!=='daily'||data.daily!==day;
    if(mode==='daily') data.daily=day;
    const xp=reward?(n-2)*4:0;
    data.xp+=xp;
    data.wins++;
    if(reward) data.food+=n-2;
    if(mode==='picture' && !data.album.includes(pic)) data.album.push(pic);
    save();
    say('leap',record?'新纪录！这次我要记在小本子上！':'拼好啦！给你一个鲸鱼抱抱！');
    const sea=el('celebrate');
    sea.classList.add('show');
    burst(sea,'✦',38);
    setTimeout(()=>sea.classList.remove('show'),1450);
    return (reward?'好感 +'+xp+'　小鱼干 +'+(n-2):'今日奖励已领取')+
      (level()>before?'<br>解锁 '+gifts[level()-1]:'');
  }
  function rewards(){
    return gifts.map((gift,i)=>'<div class="reward"><b>'+(level()>i?'✓':'Lv.'+(i+1))+'</b>'+gift+' · '+thresholds[i]+'</div>').join('')+
      '<p>通关获取好感与小鱼干，喂食额外增加 2 点好感。进度保存在当前浏览器。</p>';
  }
  save();
  return {data,level,say,win,touch,rewards};
})();
