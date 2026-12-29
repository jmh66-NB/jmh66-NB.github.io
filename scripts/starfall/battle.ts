export const cast = [
 ['绯月','符咒 · 均衡','绯樱御札','扇形符咒，进化后阴阳玉环绕追击。','神域 · 千重绯樱','展开三重樱阵，扫清身边的弹幕。','#ff636f',0],
 ['汐音','潮汐 · 追踪','逐浪水母','水珠沿波浪前行，自动转向附近目标。','沧海 · 归潮','放出追踪水母群，恢复 17% 生命。','#45f4ee',0],
 ['星璃','星轨 · 范围','星环回旋','星芒交替偏转。5 级后星环能消去近身敌弹。','星界 · 十字光','交叉星轨贯穿敌人，旋转扫射两秒，前 1.2 秒无敌。','#fed16d',0],
 ['烬羽','火羽 · 爆发','熔金飞羽','高速火羽命中后引爆，波及附近敌人。','炽翼 · 流火','朝瞄准方向连续倾泻爆裂火羽。','#ff8e3b',3],
 ['白夜','冰晶 · 控制','霜棱','发射会减速的冰锥，进化后穿透敌人。','永冬 · 寂雪','清除近身敌弹，冻结对手，每人回复 6 点，最多 24 点。','#99dcff',7],
 ['幽蝶','幻蝶 · 分裂','幽径寻香','紫蝶曲线飞行，中途分裂为双翼。','蝶梦 · 千影','放出两轮分裂蝶群，进入 2 秒无敌。','#e890ff',12]
] as const
export const maxLevel=20, milestones=[20,60,100,140]
export const chapters=['选择流派','核心强化','特殊能力','终极进化']
export const boons=[
 ['破军','所有弹幕伤害提高 22%','✧'],['流星','射击频率提高 20%','»'],['生息','生命上限 +32，立即回复 50','♡'],
 ['轻羽','移动加快 12%，冲刺冷却缩短 30%','➤'],['月轮','技能冷却缩短 25%','☾'],['共鸣','每轮追加一枚副弹','✦'],
 ['引力','吸收半径 +75，经验提高 18%','◎'],['甘泉','每次击破额外回复 6 点','✚'],['逆鳞','近身 190 范围内增伤 48%','◆'],
 ['残响','冲刺结束处爆发一圈弹幕','✺'],['星使','召唤双星，每秒追击附近目标','✵'],['碎星','每 3 轮额外散射两枚子弹','⋔'],
 ['日冕','每 2 秒向四周发射一圈穿透弹','☀'],['月蚀','每 6 秒清除身边敌弹，回复 10 点','☽'],['星坠','每 4 轮发射五枚重弹','✶']
] as const
export const center={x:1360,y:1360}
export function pool(round:number){
 return [[5,6,8],[0,1,2],[3,4,7,9,10,11],[12,13,14]][round]??[]
}
export function deal(round:number){
 const bag=pool(round).slice()
 return Array.from({length:Math.min(3,bag.length)},()=>bag.splice(Math.floor(Math.random()*bag.length),1)[0])
}
export const size=2720, duration=180, tau=Math.PI*2
export const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(n,hi))
const {cos,sin,atan2,random,hypot}=Math
type Pt={x:number,y:number}
export const dist=(a:Pt,b:Pt)=>hypot(a.x-b.x,a.y-b.y)
export const angle=(a:Pt,b:Pt)=>atan2(b.y-a.y,b.x-a.x)
export const offset=(p:Pt,a:number,n:number)=>({x:p.x+n*cos(a),y:p.y+n*sin(a)})
export function clock(t:number){return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')}
export class Unit {
 x=size/2;y=size/2;aim=0; hp=110;max=110;lv=1;xp=0;score=0;fire=0;skill=0;dash=0;ifr=0;hit=0;slow=0;ice=0;burst=0;pulse=0;serial=0;turn=1;move=0;vx=0;vy=0;wait=0;direction=1;drift=random()*tau
 brain=0;target?:Unit;evade=0;warn=0;lunge=0;wind=0;orb=0;ultimate=0;dashNova=false;elite=false
 mods=boons.map(()=>0)
 constructor(public k:number,public id:number){
   if(id){this.max=this.hp=60;this.skill=4+random()*10;this.turn=random()<.5?-1:1;this.fire=.5+random()}
 }
 get need(){return 24+this.lv*7+Math.floor(this.lv*this.lv*.58)}
 get scale(){return 1+.6*(this.lv-1)/(maxLevel-1)}
 get range(){return 12*this.scale}
 get skillTime(){return (this.id?15:[9,11,8,9,7,7.5][this.k])*(.75**this.mods[4])}
 get dashTime(){return 2.4*(.70**this.mods[3])}
 get name(){return cast[this.k][0]+(this.id?'·'+this.id:'')}
}
type Shot=Pt & {u:Unit,a:number,v:number,age:number,ttl:number,dmg:number,phase:number,r:number,heavy:boolean,split:boolean,hit:Set<Unit>,pierce:number}
type Effect=Pt & {c:string,r:number,age:number,ttl:number,a:number,label:string}
export type Input={x:number,y:number,aim:number|null,skill:boolean,dash:boolean}
export class Battle {
 units:Unit[]=[];player:Unit; shots:Shot[]=[];effects:Effect[]=[];drops:(Pt & {v:number})[]=[]
 round=0;hazards:(Pt & {age:number})[]=[];nextHazard=80
 focus={...center}
 bearing=0
 ringAt(at:number){
  const t=clamp((at-120)/44,0,1)
  return {...offset(center,this.bearing,t*680),radius:1875-1435*t}
 }
 get radius(){return this.t<120?Infinity:1875-1435*clamp((this.t-120)/44,0,1)}
 get phase(){return this.t>=150?'星蚀决战':this.t>=120?'星环收缩':this.t>=110?'即将缩圈':this.t>=80?'晶潮涌现':this.t>=40?'精英入场':'星湖初醒'}
 get outside(){return dist(this.player,this.focus)>this.radius}
 t=0;over=false; upgrades=0;chain=0;last=-10;best=0;log:string[]=[];message='';messageTime=0;cut=0;spawn=0;zones=['落樱洲','寒镜湾','枫火渡','紫藤泽']
 constructor(k:number,public sound=(s:string)=>{},public preview=false,public difficulty=1){
  this.player=new Unit(k,0);this.units.push(this.player)
  if(preview){this.player.lv=8;return}
  this.bearing=this.player.drift
  for(let i=1;i<=16;i++){
   const u=new Unit((i+k)%6,i)
   this.units.push(u)
   this.place(u)
   if(i<=3)Object.assign(u,offset(this.player,(i-1)*2.27,250+i*42))
  }
  for(let i=0;i<140;i++)this.gem()
  for(let i=0;i<8;i++)this.drops.push({...offset(this.player,i*.785,121+random()*100),v:4})
 }
 get zone(){const p=this.player;return dist(p,{x:size/2,y:size/2})<485?'星落祭坛':this.zones[+(p.x>size/2)+2*+(p.y>size/2)]}
 get rank(){return this.units.slice().sort((a,b)=>b.lv-a.lv||b.score-a.score||b.xp-a.xp||a.id-b.id)}
 place(u:Unit){
  for(let i=0;i<48;i++){
   const q=offset(this.focus,random()*tau,Math.sqrt(random())*Math.min(1740,this.radius-65))
   u.x=clamp(q.x,65,size-65);u.y=clamp(q.y,65,size-65)
   if(dist(u,this.player)>525&&this.units.every(o=>o===u||dist(o,u)>145))break}
 }
 gem(){this.drops.push({x:50+random()*(size-100),y:50+random()*(size-100),v:4})}
 msg(s:string){this.message=s;this.messageTime=2.3}
 buff(n:number){
  if(!this.upgrades||!pool(this.round-1).includes(n))return
  const p=this.player
  p.mods[n]++
  if(n===2){p.max+=32;p.hp=Math.min(p.max,p.hp+50)}
  if(n===3)p.dash=Math.min(p.dash,p.dashTime)
  if(n===4)p.skill=Math.min(p.skill,p.skillTime)
  this.upgrades=0;this.sound('pick');this.msg('已获得  ·  '+boons[n][0])
 }
 gain(u:Unit,x:number){
  if(u.hp<=0)return
  u.xp+=x*(1+u.mods[6]*.18)
  while(u.xp>=u.need&&u.lv<maxLevel){
   u.xp-=u.need;u.lv++;u.max+=u.id?7:9;u.hp=Math.min(u.max,u.hp+(u.id?12:14))
   if(!u.id){
    this.effect(u,'#fff0ad',65,'Lv.'+u.lv,.7)
    if([3,5,8,12,15,maxLevel].includes(u.lv)){
     this.sound('pick');this.msg('弹幕进化  ✦  '+evolution(u))
    }
   }
  }
 }
 nearest(u:Unit,p:Pt=u,limit=Infinity){
  let pick:Unit|undefined
  for(const o of this.units)if(o!==u&&o.hp>0){const d=dist(o,p);if(d<limit){limit=d;pick=o}}
  return pick
 }
 shot(u:Unit,a:number,m=1,p:Pt=u,heavy=false,split=false){
  if(p===u)p=offset(p,a,26*u.scale)
  const k=u.k,v=[412,320,380,600,420,350][k]*(u.id?(u.elite?.93:.82):1)
  const base=(u.id?[13,8,11,12,13,10]:[13,6.65,14,12,15,13])[k]
  this.shots.push({x:p.x,y:p.y,u,a,v,age:0,ttl:k===1?2.5:1.65,dmg:m*base*(1+(u.lv-1)*.068)*(1+.22*u.mods[0])*(u.id?(u.elite?.79:.66):1),phase:u.serial%2?1:-1,r:heavy?12:7,heavy,split,hit:new Set(),pierce:k===4&&u.lv>=5?2:0})
 }
 volley(u:Unit){
  const {k,lv,aim:a}=u
  u.fire=[.265,.265,.31,.31,.34,.37][k]*(u.id?(u.elite?1.22:1.47):1)/((1+u.mods[1]*.20)*(1+(lv-1)*.022))
  u.serial++
  if(k===2&&!u.id&&lv>=5&&u.serial%3===0)this.shot(u,a,1.4,u,true)
  if(k===4&&!u.id&&lv>=5&&u.serial%3===0)this.shot(u,a,1.7,u,true)
  if(u.mods[14]&&u.serial%4===0)for(let i=-2;i<=2;i++)this.shot(u,a+i*.14,1.25,u,true)
  const n=+(lv>=3)+ +(lv>=8)+ +(lv>=15)
  for(let i=-n;i<=n;i++){
   const d=[.15,.27,.49,.093,.235,.28][k]
   this.shot(u,a+i*d+(i&&k===2?sin(u.serial)*.26:0),i?.72:1)
   if(!i&&u.mods[11]&&u.serial%3===0){
    this.shot(u,a-.35,.85);this.shot(u,a+.35,.85)
   }
  }
  for(let i=0;i<u.mods[5];i++)this.shot(u,a+(i%2?1:-1)*(.07+.08*Math.floor(i/2)),.65)
  if(k===0&&lv>=5&&u.serial%3===0){
   for(const b of [this.t*3,this.t*3+Math.PI]){
    const p=offset(u,b,54*u.scale),o=this.nearest(u,p,470)
    this.shot(u,o&&lv>=8?angle(p,o):a,.82,p,true)
   }
  }
  if(k===1&&lv>=5&&u.serial%(u.id?3:4)===0)this.shot(u,a,2,u,true)
  if(k===2&&u.serial%2===0){
   this.ring(u,lv>=5?8:4,this.t*2,u.id?.72:1.12)
   if(!u.id&&lv>=5&&u.serial%6===0){
    this.shots=this.shots.filter(s=>s.u===u||dist(s,u)>112)
    this.effect(u,'#ffe296',112)
   }
  }
  if(k===3&&lv>=5&&u.serial%3===0)this.shot(u,a,2,u,true)
  if(k===5&&lv>=5&&u.serial%2===0)this.shot(u,a+Math.PI,1,u,true)
  if(lv>=12&&u.serial%(lv>=maxLevel?3:lv>=15?5:8)===0)this.ring(u,lv>=maxLevel?24:lv>=15?16:12,this.t*3,lv>=maxLevel?1.15:.85)
 }
 ring(u:Unit,n:number,b:number,m:number,heavy=false){for(let i=0;i<n;i++)this.shot(u,b+i*tau/n,m,u,heavy)}
 effect(p:Pt,c:string,r:number,label='',ttl=.42,a=0){this.effects.push({x:p.x,y:p.y,c,r,age:0,ttl,a,label})}
 special(u:Unit){
  u.skill=u.skillTime;u.pulse=0
  if(!u.id){this.cut=1.1;this.sound('skill')}
  this.effect(u,cast[u.k][6],240,'',.55)
  switch(u.k){
   case 0:this.shots=this.shots.filter(b=>b.u===u||dist(b,u)>330);u.burst=.68;break
   case 1:u.hp=Math.min(u.max,u.hp+.17*u.max);this.ring(u,15,u.aim,1.5,true);break
   case 2:u.burst=2;if(!u.id)u.ifr=1.2;break
   case 3:u.burst=1.36;break
   case 4:if(!u.id)this.shots=this.shots.filter(b=>b.u===u||dist(b,u)>360)
    const frozen=this.units.filter(o=>o!==u&&o.hp>0&&dist(u,o)<340)
    for(const o of frozen)o.ice=o.id?2.4:.55
    if(!u.id)u.hp=Math.min(u.max,u.hp+6*Math.min(4,frozen.length))
    this.ring(u,24,u.aim,2,true);break
   case 5:u.ifr=u.id?1.65:2;u.burst=.72;break
  }
 }
 pulse(u:Unit){
  if(u.k===0||u.k===5){u.pulse=u.k===0?.26:.4;this.ring(u,17,this.t*3,1.26,true)}
  if(u.k===2){
   u.pulse=.095
   for(let j=0;j<4;j++){
    const a=u.aim+this.t*2+j*tau/4; this.effect(u,'#ffe7a1',525,'ray',.13,a)
    for(const o of this.units)if(o!==u&&o.hp>0){
     const d=dist(o,u),da=angle(u,o)-a
     if(d<525&&cos(da)>0&&Math.abs(sin(da)*d)<o.range+12)this.damage(o,u,u.id?6:16)
    }
   }
  }
  if(u.k===3){u.pulse=.086;this.shot(u,u.aim+sin(this.t*21)*.245,1.4,u,true)}
 }
 damage(o:Unit,u:Unit,d:number){
  if(o.hp<=0||o.ifr>0||u.hp<=0)return
  // Keep evolved volleys useful without deleting high-level rivals in one hit.
  if(o.id&&!u.id)d/=1+Math.max(0,u.lv-3)*.085+Math.max(0,o.lv-3)*.048
  if(u.mods[8]&&dist(u,o)<190)d*=1.48
  if(!o.id)d*=[.65,.88,1.12][this.difficulty]
  o.hp-=d;o.hit=.13
  if(!o.id){o.ifr=.41;this.sound('hit')}
  if(u.id)this.gain(u,Math.min(3,d*.18))
  else{this.gain(u,Math.min(1.4,d*.08));this.effect(o,'#fff5ce',0,String(Math.ceil(d)),.48)}
  if(o.hp>0)return
  o.hp=0;o.wait=2+random()*2
  u.score++
  this.effect(o,cast[o.k][6],105,'',.59)
  if(!o.id){this.over=true;this.message='被 '+u.name+' 击破';return}
  if(!u.id){
   this.chain=this.t-this.last<5?this.chain+1:1;this.best=Math.max(this.chain,this.best);this.last=this.t
   this.msg('击破  '+o.name+(this.chain>1?'   /   '+this.chain+' 连击':''))
   this.sound('kill')
  }
  u.hp=Math.min(u.max,u.hp+(u.id?10:u.k===1?2:4)+u.mods[7]*6)
  this.gain(u,(u.id?1.6:1)*(13+o.lv*2+(o.elite?16:0)))
  for(let i=0;i<3;i++)this.drops.push({...offset(o,i*tau/3,35),v:4})
  this.log.unshift((u.id?u.name:'你')+'  ›  '+o.name);this.log.length=Math.min(this.log.length,3)
 }
 field(dt:number){
  if(this.t>=120)this.focus=this.ringAt(this.t)
  if(this.t>=this.nextHazard&&this.nextHazard<120){
   this.nextHazard+=6
   for(const base of [this.player,center]){
    const q=offset(base,random()*tau,85+random()*110)
    q.x=clamp(q.x,130,size-130);q.y=clamp(q.y,130,size-130)
    this.hazards.push({...q,age:0})
    this.drops.push({...q,v:26})
   }
  }
  for(const h of this.hazards)h.age+=dt
  this.hazards=this.hazards.filter(h=>h.age<4.8)
 }
 pressure(u:Unit,dt:number){
  const edge=dist(u,this.focus)-this.radius
  const hot=this.hazards.some(h=>h.age>=1.8&&dist(u,h)<123)
  if(edge<=0&&!hot)return
  u.hp=Math.max(0,u.hp-dt*((edge>0?22+Math.min(26,edge*.08):0)+(hot&&u.ifr<=0?22:0)))
  u.hit=.09
  if(!u.hp){
   u.wait=3;this.effect(u,'#f69b99',95)
   if(!u.id){this.over=true;this.message=edge>0?'未能逃离星蚀':'被失控晶潮吞没'}
  }
 }
 passive(u:Unit,dt:number){
  if(u.mods[10]&&(u.orb-=dt)<=0){
   u.orb=1
   for(const a of [this.t*3,this.t*3+Math.PI]){
    const q=offset(u,a,77),o=this.nearest(u,q,540)
    if(o)this.shot(u,angle(q,o),1.7,q,true)
   }
  }
  if((u.mods[12]||u.mods[13])&&(u.ultimate-=dt)<=0){
   if(u.mods[12]){
    u.ultimate=2
    for(let j=0;j<18;j++){
     this.shot(u,this.t+j*tau/18,1,u,true)
     this.shots[this.shots.length-1].pierce=2
    }
   }else{
    u.ultimate=6;this.shots=this.shots.filter(s=>s.u===u||dist(s,u)>245)
    u.hp=Math.min(u.max,u.hp+10);this.effect(u,'#89edde',245)
   }
  }
  if(u.dashNova&&u.dash<=u.dashTime-.16){
   u.dashNova=false;this.ring(u,18,this.t,1.3,true)
  }
 }
 steer(u:Unit,dt:number){
  const role=u.id%4
  if(!u.elite&&u.id%5===0&&this.t>=40+(u.id/5-1)*20){
   u.elite=true;u.max+=32;u.hp+=32;this.effect(u,'#f5bd67',78)
  }
  if((u.brain-=dt)<=0||!u.target||u.target.hp<=0){
   u.brain=.18+random()*.1
   let best=Infinity
   for(const o of this.units)if(o!==u&&o.hp>0){
    const d=dist(u,o)
    const score=d*((role===0||u.elite)&&d<680?.46+.54*o.hp/o.max:1)
    if(score<best){u.target=o;best=score}
   }
   if(u.elite&&u.evade<=0&&this.shots.some(b=>b.u!==u&&Math.abs(b.x-u.x)<100&&dist(b,u)<105&&cos(angle(b,u)-b.a)>.85)){
    u.turn*=-1;u.evade=.58
   }
  }
  const o=u.target!
  const d=dist(o,u),reach=role===3?380:role===2?155:260
  let a=angle(u,o)
  const lead=(role===3||u.elite)?Math.min(.48,d/730):0
  u.aim=atan2(o.y+lead*o.vy-u.y,o.x+lead*o.vx-u.x)+sin(this.t*2+u.id)*(u.elite?.035:.12)
  if(d<380&&u.skill<=0&&u.warn<=0)this.special(u)
  if(d<reach*.61||o.lv>u.lv+2&&d<245)a+=2.56*u.turn
  else if(d<reach)a+=1.5*u.turn
  else a+=sin(this.t+u.id)*.3
  if(role===1&&d>185){
   let best=335
   for(const g of this.drops){
    const m=dist(u,g)*(g.v>4?.48:1)
    if(m<best){a=angle(u,g);best=m}
   }
  }
  if(u.evade>.31)a=angle(u,o)+1.62*u.turn
  if(role===2&&u.dash<=0&&d>172&&d<355&&dist(u,this.focus)<this.radius-250){
   u.dash=5.5;u.wind=u.aim;u.warn=.65
  }
  if(u.warn>0){
   u.warn=Math.max(0,u.warn-dt);u.aim=u.wind
   if(!u.warn){u.lunge=.21;u.fire=0}
   else return {x:0,y:0}
  }
  if(u.lunge>0){a=u.wind;u.aim=a}
  const hazard=this.hazards.find(h=>h.age>.85&&dist(u,h)<150)
  if(hazard)a=angle(hazard,u)
  if(u.x<90||u.x>size-90||u.y<90||u.y>size-90||dist(u,this.focus)>this.radius-105)a=angle(u,this.focus)+u.turn*.36
  return {x:cos(a),y:sin(a)}
 }
 step(dt:number,input:Input){
  if(this.over||this.upgrades)return
  this.t=Math.min(this.preview?Infinity:duration,this.t+dt);this.messageTime-=dt;this.cut-=dt
  if(!this.preview&&this.t>=duration){this.over=true;this.message='星蚀结束';return}
  if(!this.preview){
   this.field(dt)
   if(this.t-dt<40&&this.t>=40)this.msg('精英现身  ·  金色标记')
   if(this.t-dt<80&&this.t>=80)this.msg('拾取金晶  ·  离开红色区域')
   if(this.t-dt<110&&this.t>=110)this.msg('10 秒后缩圈  ·  跟随小地图金圈')
   if(this.t-dt<150&&this.t>=150)this.msg('终局  ·  争夺榜首')
   if(this.t-dt<168&&this.t>=168)this.msg('最后 12 秒 · 对手不再复活')
  }
  if(!this.preview&&(this.spawn-=dt)<=0){this.spawn=.4;if(this.drops.length<175)this.gem()}
  for(const u of this.units){
   if(u.hp<=0){
    if(this.t<168&&(u.wait-=dt)<=0){
     const fresh=new Unit(u.k,u.id);fresh.lv=Math.min(16,Math.max(u.lv-1,Math.floor(this.t/10)+1))
     fresh.score=u.score;fresh.max+=8*(fresh.lv-1);fresh.hp=fresh.max;fresh.ifr=1
     this.units[u.id]=fresh;this.place(fresh)
    }
    continue
   }
   if(!this.preview)this.pressure(u,dt)
   if(this.over)return
   if(!u.hp)continue
   for(const k of ['lunge','evade','fire','skill','dash','ifr','slow','hit','ice','burst','pulse'] as const)u[k]-=dt
   if(u.ice>0){u.vx=u.vy=0;continue}
   let dx=input.x,dy=input.y
   const o=u.id?undefined:this.nearest(u)
   if(u.id){
    const dir=this.steer(u,dt);dx=dir.x;dy=dir.y
   }else{
    this.passive(u,dt)
    u.aim=input.aim??(o?angle(u,o):0)
    if(input.dash&&u.dash<=0){
     const a=dx||dy?atan2(dy,dx):u.aim
     u.wind=a;u.dashNova=!!u.mods[9];u.dash=u.dashTime;u.ifr=.39;this.sound('dash')
    }
    if(input.skill&&u.skill<=0)this.special(u)
   }
   u.direction=cos(u.aim)>0?1:-1
   let speed=(u.id?u.lunge>0?855:u.elite?173:122+u.id%5*6:222)*(1+.12*u.mods[3])*(u.slow>0?.52:1)
   if(!u.id&&u.dash>u.dashTime-.16){speed=940;dx=cos(u.wind);dy=sin(u.wind);this.effect(u,'#fff4c5',26,'',.2)}
   u.move=hypot(dx,dy);u.vx=dx*speed/Math.max(1,u.move);u.vy=dy*speed/Math.max(1,u.move)
   u.x=clamp(u.x+dx*dt*speed/Math.max(1,u.move),35,size-35)
   u.y=clamp(u.y+dy*dt*speed/Math.max(1,u.move),35,size-35)
   if(u.fire<=0&&(!u.id||u.target&&dist(u,u.target)<490&&u.warn<=0)){
    if(u.lunge>0)this.ring(u,8,u.wind,.8)
    this.volley(u)
   }
   if(u.burst>0&&u.pulse<=0)this.pulse(u)
  }
  const count=this.shots.length
  for(let i=0;i<count;i++){
   let b=this.shots[i],u=b.u,k=u.k
   if(u.hp<=0){b.ttl=0;continue}
   b.age+=dt;b.ttl-=dt
   if(k===1||k===0&&b.heavy&&u.lv>=8){
    const o=this.nearest(u,b,390)
    if(o){const da=angle(b,o)-b.a,rate=u.id?1.58:k===1?1.91:2.9;b.a+=clamp(atan2(sin(da),cos(da)),-dt*rate,dt*rate)}
   }
   if(k===2)b.a+=dt*(u.id?.51:.27)*b.phase
   const a=b.a+(k===1||k===5?sin(b.age*14)*b.phase*.44:0)
   b.x+=cos(a)*b.v*dt;b.y+=sin(a)*b.v*dt
   if(k===5&&!b.split&&b.age>.48){
    b.ttl=0;for(const z of [-.29,.29])this.shot(u,b.a+z,.82,b,false,true)
    continue
   }
   for(const o of this.units){
    if(o===u||o.hp<=0||o.ifr>0||b.hit.has(o)||Math.abs(o.x-b.x)>36||dist(o,b)>o.range+b.r)continue
    b.hit.add(o)
    if(k===4)o.slow=1.5
    const r=k===3?(b.heavy?112:76):24
    this.effect(b,cast[k][6],r,'',.24)
    this.damage(o,u,b.dmg)
    if(k===3)for(const v of this.units)if(v!==u&&v!==o&&dist(v,b)<r)this.damage(v,u,b.dmg*.68)
    if(b.pierce--<=0){b.ttl=0;break}
   }
  }
  this.shots=this.shots.filter(b=>b.ttl>0)
  this.effects=this.effects.filter(e=>(e.age+=dt)<e.ttl)
  this.drops=this.drops.filter(g=>{
   for(const u of this.units){
    if(u.hp<=0||Math.abs(g.x-u.x)>145+75*u.mods[6])continue
    const d=dist(g,u)
    if(d<(u.id?110:145+75*u.mods[6])){
     if(d<22){this.gain(u,g.v);return false}
     const a=angle(g,u);g.x+=cos(a)*dt*390;g.y+=sin(a)*dt*390;break
    }
   }
   return true
  })
  if(!this.preview&&this.t>=168&&!this.over&&!this.units.some(u=>u.id&&u.hp>0)&&this.rank[0]===this.player){
   this.over=true;this.message='独占星湖'
  }
  if(!this.preview&&!this.over&&this.round<milestones.length&&this.t+1e-7>=milestones[this.round]){
   this.t=Math.max(this.t,milestones[this.round]);this.round++;this.upgrades=1;this.sound('pick')
  }
 }
}
export function evolution(p:Unit){
 if(p.lv>=maxLevel)return '终式 · 星蚀盛放'
 if(p.lv>=15)return '七重星轨'
 if(p.lv>=12)return '螺旋星阵'
 if(p.lv>=8)return p.k===0?'阴阳玉追击':'多重齐射'
 if(p.lv>=5)return ['阴阳双玉','水母随行','八芒轮','熔核重炮','穿透冰锥','回身蝶'][p.k]
 return p.lv>=3?'三向展开':cast[p.k][2]
}
