import {Battle,boons,cast,maxLevel,deal,chapters,milestones,clamp,clock,duration,evolution,size} from './battle'
import {asset,View} from './render'
const $=(id:string)=>document.getElementById(id)!
const paths:Record<string,string>={
 back:'M20 12H3m7-7-7 7 7 7',
 settings:'M9 3l1-2h4l1 3 2 1 3-1 2 4-2 2v4l2 2-2 4-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-4 2-2v-4L2 8l2-4 3 1z M16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
 full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 on:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',
 off:'M3 9h4l5-5v16l-5-5H3zM16 10l6 6m0-6-6 6',
 cards:'M8 4h13v17H8zM4 17L2 3l13-2m-1 7 1.5 3.5L18 13l-2.5 1.5L14 18l-1.5-3.5L10 13l2.5-1.5z',
 guide:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
 fight:'M3 2l4 1 12 13-3 3L3 6zM14 21l7-7m-3 4 4 4M9 14l-3 4-2-2 3-4m7-5 4-4 4-1-1 5-4 4M3 14l7 7m-5-3-3 4',
 pause:'M8 5v14M16 5v14',close:'M5 5l14 14M19 5 5 19',dash:'M13 3l-9 11h7l-1 7L20 9h-8z'
}
const svg=(name:string)=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'
const icon=(name:string)=>'<i>'+svg(name)+'</i>'
document.querySelectorAll<HTMLElement>('[data-i]').forEach(e=>e.innerHTML=svg(e.dataset.i!))
const embedded=(window as any).embedded
if(location.protocol==='file:'||embedded||!location.pathname.includes('/starfall/'))$('hub').setAttribute('href','https://jmh66-nb.github.io/')
$('embers').innerHTML=Array.from({length:33},(_,i)=>'<b style="width:'+(2+i%4)+'px;height:'+(2+i%8)+'px;left:'+Math.random()*100+'%;animation-duration:'+(6+i%11)+'s;animation-delay:-'+(i%13)+'s"></b>').join('')
const modes=["普通","困难","星蚀"]
let profile={difficulty:1,kills:0,wins:0,record:0,sound:true,volume:40,auto:false,art:true,last:0}
const key='starfall.v1'
let persistent=true
try{Object.assign(profile,JSON.parse(localStorage.getItem(key)||'{}'))}catch{persistent=false}
if(![0,1,2].includes(profile.difficulty))profile.difficulty=1
function save(){try{localStorage.setItem(key,JSON.stringify(profile))}catch{persistent=false}}
const music=new Audio(asset('sky.mp3')),fx=new Audio(asset('fx.mp3'))
music.loop=true
function updateAudio(){
 document.querySelector('[data-act=sound]')!.innerHTML=icon(profile.sound?'on':'off')
 music.volume=profile.volume*.006
 if(!profile.sound||document.hidden)music.pause()
 else music.play().catch(()=>{})
}
document.querySelector('[data-act=sound]')!.innerHTML=icon(profile.sound?'on':'off')
function sound(name:string){
 if(!profile.sound)return
 const s=fx.cloneNode() as HTMLAudioElement
 s.volume=profile.volume*.009
 s.playbackRate=({dash:1.5,hit:.87,pick:1.95,kill:1.2,skill:.67} as any)[name]||1.8
 s.preservesPitch=false
 s.play().catch(()=>{})
}
let state='home',dialog='',returnTo='',selected=profile.last,book=false,match:Battle,demo:Battle,screen:View
let ready:Promise<void>,loaded=false,choices:number[]=[],nextSound=0
const keys=new Set<string>()
let mouse:{x:number,y:number}|undefined,joy={x:0,y:0},joystick=-1,origin={x:0,y:0},castNow=false,dodge=false
function release(){keys.clear();joy={x:0,y:0};joystick=-1;castNow=dodge=false;$('stick').removeAttribute('style')}
function change(s:string){release();close();state=s;$('app').dataset.screen=s}
function close(){dialog='';$('modal').hidden=true;$('panel').innerHTML='';release()}
function popup(s:string,title:string,en:string,content:string,canClose=true){
 release();dialog=s;$('modal').hidden=false;$('panel').className=s==='level'?'wide':''
 $('panel').innerHTML=(canClose?'<button id="close" aria-label="关闭" data-act="close">'+icon('close')+'</button>':'')+'<div class="kicker">'+en+'</div><h2>'+title+'</h2>'+content
}
function button(act:string,name:string){return '<button class="primary" data-act="'+act+'">'+name+'<span>»</span></button>'}
const other=(act:string,name:string)=>'<button class="sub" data-act="'+act+'">'+name+'</button>'
function guide(){
 popup('guide','对决指南','HOW TO PLAY',`<p class="guide">在星落湖与 16 名对手争夺榜首。坚持 3 分钟，按等级、击破数、经验排名。生命耗尽会提前出局。对手也会互相攻击，落败后重新入场。<br><br>收集薄荷色晶石、命中或击破敌人来升级。普通升级自动强化，最高 20 级。开战后第 20、60、100、140 秒各有一次三选一。<br><br>金色菱标标记精英。躲开刺客红线和即将爆发的红圈。金晶提供大量经验。最后一分钟跟随移动的安全区，小地图金色虚线预告下一位置，离开安全区会持续掉血。最后 12 秒对手不再复活。若你已排名第一且对手全部出局，提前获胜。角色中心白点标出判定中心，红圈标记敌弹。<br><br>WASD / 方向键移动，鼠标瞄准，自动连射。空格冲刺，E 或右键施放技能，Esc 暂停。触屏拖动左半屏移动，默认自动瞄准。<br><br>累计击破 3 / 7 / 12 名对手解锁烬羽、白夜、幽蝶。进度保存在当前浏览器。</p>`+button('close','知道了'))
}
function settings(){
 returnTo=dialog
 popup('settings','设置','SETTINGS',`<label class="line">对战难度（下局生效）<select id="difficulty"><option>普通</option><option>困难</option><option>星蚀</option></select></label>
 <label class="line">音乐和音效<input id="audio" type="checkbox" ${profile.sound?'checked':''}></label>
 <label class="line">音量<input id="volume" type="range" value="${profile.volume}"></label>
 <label class="line">自动瞄准最近敌人<input type="checkbox" id="auto" ${profile.auto?'checked':''}></label>
 <label class="line">技能立绘演出<input type="checkbox" id="art" ${profile.art?'checked':''}></label>
 <div class="stats"><span><b>${profile.kills}</b>累计击破</span><span><b>${profile.record}</b>单局最高</span><span><b>${profile.wins}</b>夺冠次数</span></div>
 <p>${persistent?'记录保存在本浏览器':'浏览器禁用了存储，记录只保留到关闭页面'}</p>`+button('close','完成'))
 ;($('difficulty') as HTMLSelectElement).selectedIndex=profile.difficulty
 $('panel').oninput=e=>{
  const a=e.target as HTMLInputElement
  if(a.id==='difficulty')profile.difficulty=(e.target as HTMLSelectElement).selectedIndex
  if(a.id==='volume')profile.volume=Number(a.value)
  if(a.id==='audio')profile.sound=a.checked
  if(a.id==='auto')profile.auto=a.checked
  if(a.id==='art')profile.art=a.checked
  updateAudio();save()
 }
}
function pause(){
 if(state!=='battle'||dialog&&dialog!=='settings')return
 popup('pause','战斗暂停','PAUSED','<p>'+modes[match.difficulty]+' · '+match.zone+' · '+evolution(match.player)+'</p><p>'+match.player.mods.map((m,i)=>m?boons[i][0]:'').filter(Boolean).join(' / ')+'</p>'+button('close','继续战斗')+other('settings','设置')+other('leave','结算离场'))
}
function level(){
 const p=match.player
 choices=deal(match.round-1)
 popup('level',chapters[match.round-1],'AUGMENT　0'+match.round+' / 04','<p>'+clock(milestones[match.round-1])+'　·　'+evolution(p)+'　·　选择一项强化</p><div class="options">'+choices.map((n,i)=>`<button data-act="pick${i}"><b>${boons[n][2]}</b><strong>${boons[n][0]}</strong><small>${boons[n][1]}</small><small>〔 ${i+1} 〕</small></button>`).join('')+'</div>',false)
}
function end(left=false){
 if(dialog==='end')return
 match.over=true
 const p=match.player,rank=match.rank.indexOf(p)+1,win=!left&&rank===1&&p.hp>0
 const unlocked=cast.filter(c=>c[7]>profile.kills&&profile.kills+p.score>=c[7]).map(c=>c[0])
 profile.kills+=p.score;profile.record=Math.max(p.score,profile.record);if(win)profile.wins++
 save()
 const boardKey='starfall:'+['normal','hard','extreme'][match.difficulty]
 popup('end',win?'冠冕':'本局结算',win?'VICTORY':'RESULT',`<p>${left?'提前离场':match.message}　·　第 ${rank} 名　·　${clock(match.t)}</p>
 <div class="stats"><span><b>${p.lv}</b>等级</span><span><b>${p.score}</b>击破</span><span><b>${match.best}</b>最高连击</span></div>
 <p>${unlocked.length?'新角色解锁　'+unlocked.join('、'):'累计击破 '+profile.kills+'　·　已解锁 '+cast.filter(c=>c[7]<=profile.kills).length+' / 6'}</p><div id="rank-note" role="status">${left?'提前离场不计榜':p.score?'':'击破至少一名对手可上榜'}</div><a style="color:var(--gold)" href="../leaderboard.html?board=${boardKey}#boards">查看${modes[match.difficulty]}击破榜 →</a>`+button('replay','再来一局')+other('select','选择角色')+other('home','返回主界面'),false)
 if(!left&&p.score>0)(window as any).Arcade?.record(boardKey,p.score)
}
function select(k:number){
 selected=k
 const c=cast[k],lock=c[7]>profile.kills
 $('select').style.setProperty('--tint',c[6])
 $('sectionTitle').textContent=book?'角色图鉴':'选择角色'
 $('portrait').title='点击查看完整立绘'
 $('roster').innerHTML=cast.map(([n,,,,,,,l],i)=>`<button data-act="char${i}" class="face ${i===k?'active':''}"><img alt="" src="${asset('c'+i+'.webp')}"><strong>${n}</strong>${l>profile.kills?'<small>'+l+' 击破解锁</small>':''}</button>`).join('')
 ;($('portrait') as HTMLImageElement).src=asset('p'+k+'.webp')
 $('bio').innerHTML=`<h2>${c[0]}<small>${c[1]}</small></h2><h3><small>普攻</small>${c[2]}</h3><p>${c[3]}</p><h3><small>技能</small>${c[4]}</h3><p>${c[5]}</p>`
 demo=new Battle(k,()=>{},true);$('demo').append(screen.screen,screen.overlay);screen.host=$('demo')
 ;($('play') as HTMLButtonElement).disabled=lock
 $('play').innerHTML=lock?'累计击破解锁　'+profile.kills+' / '+c[7]:icon('fight')+'出击 <span>»</span>'
}
function start(){
 if(cast[selected][7]>profile.kills)return
 change('battle');mouse=undefined;match=new Battle(selected,sound,false,profile.difficulty);profile.last=selected;save()
 screen.host=$('field');$('field').append(screen.screen,screen.overlay)
 $('cut').style.backgroundImage='linear-gradient(transparent,#0b0e2cd9),url("'+asset('p'+selected+'.webp')+'")'
 $('cut').textContent=cast[selected][4];$('cut').hidden=true
 $('hero').innerHTML=`<img alt="" src="${asset('c'+selected+'.webp')}"><div><b id="who"></b><small id="hp"></small><em><i id="life"></i></em><em><i id="xp"></i></em></div>`
 screen.draw(match);hud();prev=performance.now()
}
function action(a:string){
 if(a==='art'){
  popup('art','','','<img alt="'+cast[selected][0]+'" src="'+asset('p'+selected+'.webp')+'">')
  $('panel').className='viewer'
  return
 }
 if(a==='sound'){profile.sound=!profile.sound;updateAudio();save();return}
 if(a==='full'){
  if(document.fullscreenElement)document.exitFullscreen()
  else if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>{})
  else popup('full','全屏','DISPLAY','<p>此浏览器不支持网页全屏，可以横屏游玩。</p>')
  return
 }
 if(a==='close'){if(dialog==='settings'&&returnTo==='pause')pause();else close();return}
 if(a==='guide')guide()
 if(a==='settings')settings()
 if(a==='home')change('home')
 if(a==='pause')pause()
 if(a==='leave')end(true)
 if(a==='select'||a==='gallery'){
  change('select');book=a==='gallery'
  if(!screen){
   screen=new View($('demo'));ready=screen.init().then(()=>{loaded=true}).catch(()=>{popup('failed','加载失败','ERROR','<p>游戏素材无法加载，请检查 art 目录，或打开单文件版。</p>'+button('reload','重新加载'),false)})
  }
  select(selected)
 }
 if(a==='reload')location.reload()
 if(a.startsWith('char'))select(+a.slice(4))
 if(a==='try'){demo.player.skill=0;demo.special(demo.player);sound('skill')}
 if(a==='play'||a==='replay'){
  if(!loaded){$('play').textContent='加载中…';ready.then(()=>{if(loaded&&state==='select')start()})}else start()
 }
 if(a.startsWith('pick')&&dialog==='level'){
  match.buff(choices[+a.slice(-1)]);close();prev=performance.now()
 }
 if(a==='skill')castNow=true
 if(a==='dash')dodge=true
}
document.addEventListener('click',e=>{
 const el=(e.target as Element).closest<HTMLElement>('[data-act]')
 if(el&&!el.closest('[hidden]')&&(!dialog||el.closest('#panel')))action(el.dataset.act!)
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!e.repeat){
  if(dialog){if($('close'))action('close')}
  else if(state==='battle')pause()
  else if(state==='select')change('home')
  return
 }
 if(dialog==='level'&&!e.repeat&&/^[123]$/.test(e.key))action('pick'+(Number(e.key)-1))
 if(dialog||state!=='battle')return
 if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault()
 keys.add(e.code)
 if(!e.repeat){if(e.code==='KeyE')castNow=true;if(e.code==='Space')dodge=true}
})
document.addEventListener('keyup',e=>keys.delete(e.code))
$('battle').oncontextmenu=e=>e.preventDefault()
$('battle').onpointerdown=e=>{
 if(dialog||(e.target as Element).closest('button'))return
 if(e.pointerType==='mouse'){mouse={x:e.clientX,y:e.clientY};if(e.button===2)castNow=true}
 else if(e.clientX<innerWidth*.58&&joystick===-1){
   joystick=e.pointerId;origin={x:e.clientX,y:e.clientY}
   $('battle').setPointerCapture(e.pointerId)
   Object.assign($('stick').style,{left:origin.x-51+'px',top:origin.y-51+'px',transform:'none'})
 }
}
$('battle').onpointermove=e=>{
 if(e.pointerType==='mouse')mouse={x:e.clientX,y:e.clientY}
 if(joystick===e.pointerId){
  joy={x:(e.clientX-origin.x)/39,y:(e.clientY-origin.y)/39}
  const m=Math.max(1,Math.hypot(joy.x,joy.y))
  $('stick').style.setProperty('--x',joy.x/m*32+'px');$('stick').style.setProperty('--y',joy.y/m*32+'px')
 }
}
$('battle').onpointerup=$('battle').onpointercancel=e=>{if(e.pointerId===joystick)release()}
window.onblur=()=>{release();if(!dialog)pause()}
document.onvisibilitychange=()=>{if(document.hidden&&!dialog)pause();updateAudio()}
document.addEventListener('pointerdown',()=>{if(music.paused&&profile.sound)updateAudio();if(state!=='battle'&&performance.now()>nextSound){sound('click');nextSound=performance.now()+140}})
function input(){
 const p=match.player,down=(a:string,b:string)=>+(keys.has(a)||keys.has(b))
 return {x:down('KeyD','ArrowRight')-down('KeyA','ArrowLeft')+joy.x,y:down('KeyS','ArrowDown')-down('KeyW','ArrowUp')+joy.y,
  aim:mouse&&!profile.auto?Math.atan2(mouse.y-screen.oy-p.y*screen.zoom,mouse.x-screen.ox-p.x*screen.zoom):null,skill:castNow,dash:dodge}
}
function hud(){
 const b=match,p=b.player,rank=b.rank
 $('who').textContent=cast[p.k][0]+'  Lv.'+p.lv
 $('hp').textContent=Math.ceil(p.hp)+' / '+p.max
 $('life').style.width=100*p.hp/p.max+'%';$('xp').style.width=(p.lv===maxLevel?100:100*p.xp/p.need)+'%'
 $('time').textContent=clock(Math.ceil(duration-b.t))
 $('place').textContent=b.phase+' · '+p.score+' 击破'
 const until=milestones[b.round]
 $('track').textContent=b.outside?'⚠ 返回安全区':b.t>=110&&b.t<120?'缩圈倒计时 '+Math.ceil(120-b.t)+'s':until?'下次强化 '+Math.max(0,Math.ceil(until-b.t))+'s':b.zone
 $('track').classList.toggle('warning',b.outside||b.t>=110&&b.t<120)
 $('life').classList.toggle('critical',p.hp<p.max*.3)
 $('leaders').innerHTML='<b>排名　#'+(rank.indexOf(p)+1)+'</b>'+rank.slice(0,5).map((u,i)=>`<div><span>Lv.${u.lv}</span>${i+1}　${u.id?u.name:'你'}</div>`).join('')
 $('kills').innerHTML=b.log.join('<br>')
 $('msg').textContent=b.messageTime>0?b.message:''
 $('cut').hidden=!profile.art||b.cut<=0
 $('hint').hidden=b.t>7;$('hint').textContent=profile.auto?'WASD 移动　·　自动瞄准':'WASD 移动　·　鼠标瞄准　·　自动连射'
 for(const [id,cool,label,symbol] of [['dash',p.dash,'冲刺','dash'],['skill',p.skill,'技能','fight']] as const){
  $(id).classList.toggle('cool',cool>0)
  $(id).innerHTML=(cool>0?'<strong>'+cool.toFixed(1)+'</strong>':icon(symbol))+'<small>'+label+(matchMedia('(pointer:coarse)').matches?'':id==='skill'?' E':' ␣')+'</small>'
 }
 const c=($('map') as HTMLCanvasElement).getContext('2d')!
 c.clearRect(0,0,300,300);c.globalAlpha=.6;c.drawImage(screen.ground,0,0,300,300);c.globalAlpha=1
 const m=300/size;c.strokeStyle='#eee5';c.lineWidth=2;c.strokeRect(-screen.ox/screen.zoom*m,-screen.oy/screen.zoom*m,screen.w/screen.zoom*m,screen.h/screen.zoom*m)
 if(b.t>=110){
  const ring=b.ringAt(b.t),next=b.ringAt(Math.max(120,b.t)+10)
  const drawRing=(r:typeof ring)=>c.arc(r.x*m,r.y*m,r.radius*m,0,Math.PI*2)
  c.save();c.beginPath();c.rect(0,0,300,300);c.moveTo((ring.x+ring.radius)*m,ring.y*m);drawRing(ring)
  c.fillStyle='#e02b5366';c.fill('evenodd')
  c.beginPath();drawRing(ring);c.strokeStyle='#a6ffed';c.lineWidth=4;c.stroke()
  if(next.radius<ring.radius){
   c.beginPath();drawRing(next);c.strokeStyle='#ffcc83';c.setLineDash([6,6]);c.stroke()
  }
  const final=b.ringAt(duration)
  c.fillStyle='#ffe390';c.fillRect(final.x*m-5,final.y*m-5,10,10)
  c.restore()
 }
 for(const h of b.hazards){c.fillStyle='#ff4066aa';c.beginPath();c.arc(h.x*m,h.y*m,14,0,Math.PI*2);c.fill()}
 for(const u of [...b.units].reverse())if(u.hp>0){
  c.fillStyle=!u.id?'#64ffef':u.elite?'#ffd34e':u.lv>p.lv+1?'#ff364c':'#ffb186';c.beginPath();c.arc(m*u.x,m*u.y,u.id?5:9,0,Math.PI*2);c.fill()
  if(!u.id){c.strokeStyle='white';c.lineWidth=3;c.stroke()}
 }
}
let prev=performance.now(),lastHud=0
function frame(now:number){
 let dt=clamp((now-prev)/1000,0,.1);prev=now
 if(!dialog&&loaded&&state!=='home'){
  const playing=state==='battle',b=playing?match:demo
  const control=playing?input():{x:0,y:0,aim:-.2+Math.sin(demo.t)*.36,dash:false,skill:false}
  while(dt>0){
   const tick=Math.min(1/60,dt);b.step(tick,control);dt-=tick;control.dash=control.skill=false;castNow=dodge=false
  }
  screen.draw(b)
  if(playing){
   if(now-lastHud>84){hud();lastHud=now}
   if(b.over)end();else if(b.upgrades)level()
  }
 }
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
