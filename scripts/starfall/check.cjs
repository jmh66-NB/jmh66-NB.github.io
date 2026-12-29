// Run with npm test. All fixtures are local, with a reproducible RNG.
const assert = require('node:assert/strict')
const mod = {exports:{}}
const result = require('esbuild').buildSync({entryPoints:['battle.ts'], write:false, format:'cjs',platform:'node'})


let seed=109819
const rng=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
Math.random=rng
new Function('module',result.outputFiles[0].text)(mod)
const {cast, Battle, duration, size, dist, deal, milestones, maxLevel, center} = mod.exports
const idle={x:0,y:0,aim:null,skill:false,dash:false}
for(let i=0;i<6;i++){
 const demo=new Battle(i,()=>{},true)
 demo.step(1/60,{...idle,skill:true})
 assert(demo.player.skill>0)
 for(let j=0;j<200;j++)demo.step(1/60,idle)
 assert(demo.shots.length>0&&demo.shots.every(s=>isFinite(s.x+s.y)))
 const b=new Battle(i)
 const p=b.player
 assert.equal(b.units.length,17)
 b.step(.01,{...idle,x:1,dash:true})
 assert(p.ifr>0&&p.dash>0&&p.x>size/2)
 const hp=p.hp
 b.damage(p,b.units[2],1000)
 assert.equal(p.hp,hp)
 b.gain(p,p.need)
 assert.equal(b.upgrades,0)
 assert.equal(p.lv,2)
 b.gain(p,1e6)
 assert.equal(p.lv,maxLevel)
 assert.equal(p.scale,1.6)
 assert.equal(b.upgrades,0)
 for(const [j,at] of milestones.entries()){
 b.t=at-.005
 b.step(.01,idle)
 assert.equal(b.upgrades,1)
 assert.equal(b.round,j+1)
 let t=b.t
 b.step(1/60,idle)
 assert.equal(b.t,t)
 const cards=deal(j)
 assert.equal(new Set(cards).size,3)
 b.buff(-1)
 assert.equal(b.upgrades,1)
 b.buff(cards[0])
 b.buff(cards[0])
 assert.equal(p.mods[cards[0]],1)
 b.step(.01,idle)
 }
 assert.equal(b.upgrades,0)
 assert(p.max>hp)
 p.ifr=0
 b.damage(p,b.units[2],1000)
 assert(b.over&&p.hp===0)
 const game=new Battle(i)
 let peak=0
 for(let frame=0;frame<duration*60+2&&!game.over;frame++){
  const o=game.nearest(game.player)
  const a=o?Math.atan2(o.y-game.player.y,o.x-game.player.x):0
  const d=o?dist(o,game.player):0
  const v=a+(d>350?.25:d<180?2.72:1.7)
  game.step(1/60,{x:Math.cos(v),y:Math.sin(v),aim:null,skill:d<340,dash:false})
  if(game.upgrades)game.buff(deal(game.round-1)[0])
  peak=Math.max(peak,game.shots.length)
 }
 assert(game.over)
 assert(game.player.hp===0||game.t>=duration||(game.t>=168&&game.rank[0]===game.player&&game.units.slice(1).every(o=>!o.hp)))
 assert(game.player.lv<=maxLevel&&game.player.scale<=1.6)
 assert(game.units.every(u=>isFinite(u.hp+u.y+u.x)))
 console.log(cast[i][0],Math.floor(game.t),'s, level',game.player.lv,'kills',game.player.score,'peak bullets',peak)
}
const preview=new Battle(0,()=>{},true)
preview.t=140
preview.step(.01,idle)
assert.equal(preview.upgrades,0)
assert.equal(preview.round,0)
assert.equal(preview.hazards.length,0)
const dead=new Battle(0)
dead.t=19.999
dead.player.hp=1
dead.damage(dead.player,dead.units[1],50)
dead.step(.01,idle)
assert(dead.over&&!dead.upgrades)
const endgame=new Battle(0)
endgame.t=149
endgame.nextHazard=Infinity
endgame.round=4
const foe=endgame.units[1]
foe.score=7;foe.hp=0;foe.wait=0
endgame.step(.01,idle)
assert(endgame.units[1].hp>0&&endgame.units[1].score===7)
assert(dist(endgame.units[1],endgame.focus)<endgame.radius)
const rival=endgame.units[2]
rival.hp=0;rival.wait=0
endgame.t=169
endgame.step(.01,idle)
assert.equal(endgame.units[2].hp,0)
endgame.player.x=endgame.focus.x>center.x?40:size-40;endgame.player.y=40
const health=endgame.player.hp
endgame.step(.01,idle)
assert(endgame.outside&&endgame.player.hp<health)
const crystal=new Battle(2)
crystal.t=80;crystal.field(.01)
assert.equal(crystal.hazards.length,2)
Object.assign(crystal.player,{x:crystal.hazards[0].x,y:crystal.hazards[0].y})
crystal.pressure(crystal.player,.1)
assert.equal(crystal.player.hp,110)
crystal.field(2)
crystal.pressure(crystal.player,.1)
assert(crystal.player.hp<110)
crystal.field(3)
assert.equal(crystal.hazards.length,0)
const solo=new Battle(0)
solo.t=168;solo.round=4;solo.player.lv=20
for(const rival of solo.units.slice(1))rival.hp=0
solo.step(.01,idle)
assert(solo.over && solo.message==='独占星湖')
const edge=new Battle(0)
edge.t=165;edge.field(.01)
assert(edge.outside && edge.radius===440)
Object.assign(edge.player,edge.focus)
assert(!edge.outside)
const timed=new Battle(1)
timed.t=duration-.005
timed.step(.01,idle)
assert(timed.over&&timed.player.hp>0)
console.log('PASS')
