import {Application,Sprite,Texture,Container} from 'pixi.js'
import {Battle,cast,Unit,size,offset,dist,tau,clamp} from './battle'
export const asset=(name:string)=>(window as any).embedded?.[name]||'art/'+name
const {sin,cos,min,max}=Math
type C=CanvasRenderingContext2D
function canvas(n:number){const b=document.createElement('canvas');b.width=b.height=n;return b}
function circle(c:C,x:number,y:number,r:number,color:string,w=0){
 c.beginPath();c.arc(x,y,r,0,tau)
 if(w){c.strokeStyle=color;c.lineWidth=w;c.stroke()}else{c.fillStyle=color;c.fill()}
}
function glyph(k:number){
 const b=canvas(96),c=b.getContext('2d')!,col=cast[k][6]
 c.translate(48,48);c.fillStyle=col;c.strokeStyle='#fff9e4';c.lineWidth=2.5;c.shadowColor=col;c.shadowBlur=12
 const path=(str:string)=>{const p=new Path2D(str);c.fill(p);c.stroke(p)}
 if(k===0){
  path('M-21 -11 H21 V11 H-21Z');c.fillStyle='#fff9e4';c.rotate(Math.PI/4);c.fillRect(-6,-6,12,12);c.rotate(-Math.PI/4);c.fillRect(13,-8,3,16);c.fillRect(-16,-8,2,16)
 }else if(k===1){
  circle(c,0,0,16,col);circle(c,0,0,16,'#efffff',2);circle(c,4,-5,6,'white')
 }else if(k===2){
  c.beginPath();for(let j=0;j<10;j++){let a=j*tau/10,r=j%2?10:24;c.lineTo(cos(a)*r,sin(a)*r)}c.closePath();c.fill();c.stroke()
 }else if(k===3)path('M-35 0 Q-4 -4 0 -11 L-5 -5 Q25 -17 26 0 Q24 16 -2 8 L4 5Z')
 else if(k===4)path('M-29 0L-6 -9L33 0L-6 9Z')
 else for(let i of [-1,1]){c.save();c.scale(1,i);path('M0 0 C28 -39 32 6 2 0 Q-25 -33 -17 -4 Q-13 4 0 0');c.restore()}
 circle(c,0,0,4,'white');return b
}
export class View{
 app?:Application;layer=new Container();pool:Sprite[]=[];used=0;textures=new Map<any,Texture>()
 ground!:HTMLImageElement;units:HTMLImageElement[]=[];bullets=cast.map((_,i)=>glyph(i));overlay:HTMLCanvasElement;screen:HTMLCanvasElement
 c:C;fallback?:C;zoom=1;ox=0;oy=0;w=0;h=0;dpr=1;camX=0;camY=0
 constructor(public host:HTMLElement){
   this.screen=canvas(1);this.overlay=canvas(1);this.c=this.overlay.getContext('2d')!
   host.append(this.screen,this.overlay)
 }
 async init(){
  const load=async(s:string)=>{const img=new Image();img.src=asset(s);await img.decode();return img}
  const names=['lake',...['','_1','_2','_3'].flatMap(suffix=>cast.map((_,i)=>'c'+i+suffix))]
  ;[this.ground,...this.units]=await Promise.all(names.map(s=>load(s+'.webp')))
  if(location.protocol!=='file:'||(window as any).embedded){
   try{
    const app=new Application()
    await app.init({canvas:this.screen,preference:'webgl',autoStart:false,background:0x061529,resolution:1,width:1,height:1})
    app.stage.addChild(this.layer);this.app=app
   }catch{
    const other=canvas(1);this.screen.replaceWith(other);this.screen=other
   }
  }
  if(!this.app)this.fallback=this.screen.getContext('2d')!
 }
 image(img:HTMLCanvasElement|HTMLImageElement,x:number,y:number,w:number,h:number,r=0,alpha=1){
  if(this.app){
   let tex=this.textures.get(img)
   if(!tex){tex=Texture.from(img);this.textures.set(img,tex)}
   let s=this.pool[this.used++]
   if(!s){s=new Sprite(tex);s.anchor.set(.5);this.layer.addChild(s);this.pool.push(s)}
   s.visible=true;s.texture=tex;s.position.set(x,y);s.scale.set(w/tex.width,h/tex.height);s.rotation=r;s.alpha=alpha
  }else{
   const c=this.fallback!;c.save();c.translate(x,y);c.rotate(r);c.globalAlpha=alpha;c.scale(w<0?-1:1,1)
   c.drawImage(img,-Math.abs(w)/2,-h/2,Math.abs(w),h);c.restore()
  }
 }
 resize(b:Battle){
  let w=this.host.clientWidth,h=this.host.clientHeight,d=min(devicePixelRatio,1.7)
  if(!w||!h)return
  if(this.w!==w||this.h!==h||this.dpr!==d){
   this.w=w;this.h=h;this.dpr=d;this.overlay.width=Math.round(w*d);this.overlay.height=Math.round(h*d)
   if(this.app)this.app.renderer.resize(this.overlay.width,this.overlay.height)
   else{this.screen.width=this.overlay.width;this.screen.height=this.overlay.height}
  }
  const z=this.zoom=b.preview?min(w/630,h/400):clamp(min(w/1150,h/720),.51,1.65)
  const p=b.player
  this.camX=b.preview?p.x:clamp(p.x,min(w/2/z,size/2),max(size-w/2/z,size/2))
  this.camY=b.preview?p.y:clamp(p.y,min(h/2/z,size/2),max(size-h/2/z,size/2))
  this.ox=w/2-this.camX*z;this.oy=h/2-this.camY*z
  this.layer.scale.set(d*z);this.layer.position.set(this.ox*d,this.oy*d)
 }
 draw(b:Battle){
  this.resize(b)
  const c=this.c,d=this.dpr,z=this.zoom,w=this.w,h=this.h,p=b.player
  this.used=0;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,w*d,h*d)
  c.setTransform(d*z,0,0,d*z,this.ox*d,this.oy*d)
  if(this.fallback){
   const f=this.fallback;f.setTransform(1,0,0,1,0,0);f.fillStyle='#09162d';f.fillRect(0,0,w*d,h*d);f.setTransform(c.getTransform())
  }
  this.image(this.ground,size/2,size/2,size,size)
  c.strokeStyle='#ffdb98';c.lineWidth=4;c.strokeRect(4,4,size-8,size-8)
  const visible=(v:{x:number,y:number})=>Math.abs(v.x-this.camX)<w/2/z+120&&Math.abs(v.y-this.camY)<h/2/z+120
  if(!b.preview){
   c.save()
   if(isFinite(b.radius)){
    const center=b.focus
    c.beginPath();c.rect(0,0,size,size);c.moveTo(center.x+b.radius,center.y)
    c.arc(center.x,center.y,b.radius,0,tau)
    c.fillStyle='#b70f444f';c.fill('evenodd')
    circle(c,center.x,center.y,b.radius,'#ff48657a',14)
    circle(c,center.x,center.y,b.radius,'#ffdcbb',3)
    if(b.outside||dist(p,center)>b.radius-160){
     c.save();c.translate(p.x,p.y);c.rotate(Math.atan2(center.y-p.y,center.x-p.x))
     c.translate(107,0);c.fillStyle='#89ffdc';c.fill(new Path2D('M18 0L-3 -14L3 0L-3 14Z'));c.restore()
    }
   }
   for(const f of b.hazards)if(visible(f)){
    circle(c,f.x,f.y,123,f.age<1.8?'#ffad641c':'#fb365b50')
    circle(c,f.x,f.y,123,f.age<1.8?'#ffb558':'#ff434c',3)
    if(f.age<1.8)circle(c,f.x,f.y,123*f.age/1.8,'#ffdfba',2)
   }
   for(const u of b.units)if(u.hp>0&&u.warn>0){
    const q=offset(u,u.wind,210)
    c.beginPath();c.moveTo(u.x,u.y);c.lineTo(q.x,q.y)
    c.lineWidth=26;c.strokeStyle='#ff24403d';c.stroke()
    c.lineWidth=2;c.strokeStyle='#ff9d86';c.stroke()
    circle(c,q.x,q.y,9+20*u.warn,'#ff9d86',2)
   }
   if(p.mods[10])for(const a of [b.t*3,b.t*3+Math.PI]){
    const q=offset(p,a,77);circle(c,q.x,q.y,12,'#ffdc844d');circle(c,q.x,q.y,6,'#ffe5a1')
   }
   c.restore()
  }
  for(const g of b.drops)if(visible(g)){
    if(g.v>4){circle(c,g.x,g.y,16+sin(b.t*5)*3,'#ffd08e',2);circle(c,g.x,g.y,10,'#ffcb58');continue}
    c.save();c.translate(g.x,g.y+sin(b.t*3+g.x)*2);c.scale(.68,1);c.rotate(.785);c.shadowBlur=9;c.shadowColor='#65fff4'
    c.fillStyle='#5efed7';c.fillRect(-5,-5,10,10);c.fillStyle='#edfffb';c.fillRect(-3,-3,6,6);c.restore()
  }
  for(const u of b.units)if(u.hp>0&&visible(u))this.unit(u,b)
  for(const a of b.shots)if(visible(a)){
    const k=a.u.k,m=a.heavy?62:a.u.id?37:46
    const spin=k===2?a.age*6:a.a
    if(!(a.heavy&&k===0))this.image(this.bullets[k],a.x,a.y,m,m,spin)
    if(a.heavy&&k===0){
      circle(c,a.x,a.y,12,'#fff9de');c.beginPath();c.arc(a.x,a.y,12,a.age*6,a.age*6+Math.PI);c.fillStyle='#c81b3c';c.fill()
      for(const j of [-1,1]){const q=offset(a,a.age*6,j*6);circle(c,q.x,q.y,6,j>0?'#fff9de':'#c81b3c');circle(c,q.x,q.y,2,j<0?'#fff9de':'#c81b3c')}
    }
    if(a.u.id)circle(c,a.x,a.y,a.r+3,'#ff7482bf',1.3)
    else{
     c.beginPath();c.moveTo(a.x,a.y);c.lineTo(a.x-cos(a.a)*23,a.y-sin(a.a)*23);c.strokeStyle=cast[k][6]+'77';c.lineWidth=2;c.stroke()
    }
  }
  if(this.app){for(let i=this.used;i<this.pool.length;i++)this.pool[i].visible=false;this.app.render()}
  c.textAlign='center'
  for(const f of b.effects){
   const t=f.age/f.ttl;c.save();c.globalAlpha=1-t
   if(f.label==='ray'){
    const q=offset(f,f.a,f.r);c.beginPath();c.moveTo(f.x,f.y);c.lineTo(q.x,q.y);c.strokeStyle=f.c;c.lineWidth=15;c.shadowColor='#ff9932';c.shadowBlur=16;c.stroke();c.strokeStyle='white';c.lineWidth=6;c.stroke()
   }else if(f.label){
    c.fillStyle=f.c;c.font='bold 18px Georgia';c.fillText(f.label,f.x+18,f.y-34-t*45)
   }else{
    circle(c,f.x,f.y,f.r*t,f.c,4)
    for(let j=0;j<9;j++){const q=offset(f,j*tau/9,f.r*(j%2?.67:1.19)*t);circle(c,q.x,q.y,3,f.c)}
   }
   c.restore()
  }
  if(!b.preview){
   const o=b.nearest(p)
   if(o&&!visible(o)){
    const a=Math.atan2(o.y-p.y,o.x-p.x),q=offset(p,a,114)
    c.save();c.translate(q.x,q.y);c.rotate(a);c.fillStyle='#ffdf9f';c.fill(new Path2D('M13 0L-5 -8L0 0L-5 8Z'));c.restore()
   }
  }
 }
 unit(u:Unit,b:Battle){
  const c=this.c,s=u.scale,x=u.x,y=u.y,t=b.t,me=!u.id,col=cast[u.k][6]
  const pose=u.hit>0?3:u.burst>0||u.skill>u.skillTime-.30||u.serial%3===1&&u.fire>0?2:u.move?1:0
  const img=this.units[u.k+pose*6],h=(b.preview?116:me?82:72)*s
  const bob=sin(t*(u.move?15:4)+u.drift)*(u.move?4:2)
  const recoil=max(0,.12-(t*4%1))*(u.fire>0?28:0)
  const facing=u.direction
  this.image(img,x-cos(u.aim)*recoil,y-6*s+bob,img.width/img.height*h*facing,h,(u.move?sin(t*15)*.063:0)+max(0,u.hit)*u.direction,u.ifr>0?.72:1)
  c.save();c.translate(x,y)
  c.scale(1,.38);circle(c,0,h*1.05,32*s,me?'#ffe599':'#ff7181',2.5)
  c.restore()
  if(u.hit>0)circle(c,x,y,h*.35,'#fff4d966')
  if(u.ice>0||u.ifr>0){circle(c,x,y,46*s,u.ice>0?'#79e4ff66':'#ffe9be22');circle(c,x,y,46*s,u.ice>0?'#bafcff':'#ffe8ac',2)}
  if(u.k===0&&u.lv>=5){
   for(const a of [t*3,t*3+Math.PI]){const q=offset(u,a,54*s);circle(c,q.x,q.y,9,'#fff2cd');circle(c,q.x,q.y,6,'#d62f51');circle(c,q.x+2,q.y,3,'white')}
  }
  if(!b.preview){
   c.save();c.textAlign='center';const y0=y-h*.64
   if(me){
    const q=offset(u,u.aim,57*s);circle(c,q.x,q.y,4,'#fff5ce')
    circle(c,x,y,4,'white');circle(c,x,y,5,'#ad3249',1)
   }
   c.fillStyle='#091429cc';c.fillRect(x-29,y0,58,6)
   c.fillStyle=me?'#56f8c9':'#ff7982';c.fillRect(x-28,y0+1,56*(u.hp/u.max),4)
   const danger=!me&&u.lv>b.player.lv+1
   c.fillStyle=me?'#ffe2a0':u.elite?'#ffd66e':danger?'#ff8585':'white'
   c.font='bold '+max(13,10/this.zoom)+'px sans-serif';c.shadowColor='#07131e';c.shadowBlur=4
   c.fillText((me?'◆ 我':(u.elite?'◆ ':danger?'⚠ ':'')+u.name)+'  Lv.'+u.lv,x,y0-5);c.restore()
  }
 }
}
