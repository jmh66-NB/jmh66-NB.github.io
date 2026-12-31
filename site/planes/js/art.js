// 所有战机以机芯为原点，左右机翼共用一套轮廓。缓存静态装甲，尾焰单独绘制。
const FleetArt = (() => {
  const models = {
    pulse: ['#2e67eb','#63fcff','M3 -12 L18 0 L22 -7 L23 12 L11 9 L10 16 L4 13 Z'],
    fan: ['#8335da','#ff83f1','M3 -9 L24 -13 L18 -2 L23 6 L9 11 L6 17 L3 11 Z'],
    lance: ['#007b81','#75ff9c','M3 -5 L10 -15 L14 -5 L14 3 L20 12 L8 9 L5 16 Z'],
    fighter: ['#c02057','#ff7862','M3 -9 L11 -4 L19 -15 L20 0 L14 9 L5 12 Z'],
    scout: ['#c64516','#ffbf4b','M2 -10 L19 6 L21 14 L7 9 L3 14 Z'],
    bomber: ['#7d2f9d','#ffa24f','M3 -10 L16 -14 L22 -4 L22 9 L17 14 L6 10 Z'],
    dart: ['#bb215b','#ff69c7','M3 -8 L14 -18 L12 -4 L21 15 L5 9 Z'],
    boss: ['#782450','#ffbd55','M3 -11 L10 -14 L12 -8 L18 -12 L22 -6 L23 7 L21 13 L18 5 L13 8 L9 15 L3 11 Z'],
  };
  const cache = {};
  function hull(type) {
    if (cache[type]) return cache[type];
    const [base, light, wing] = models[type];
    const img = document.createElement('canvas');
    img.width = img.height = 240;
    const g = img.getContext('2d');
    g.translate(120,120);
    g.scale(4,4);
    const friendly = ['pulse','fan','lance'].includes(type);
    const armor = friendly ? '#e8f6ff' : '#5a477d';
    function paint(path, fill, stroke = '#122046', width = 0.7) {
      const shape = new Path2D(path);
      g.fillStyle = fill;
      g.fill(shape);
      if (!stroke) return;
      g.lineWidth = width;
      g.strokeStyle = stroke;
      g.stroke(shape);
    }
    for (const flip of [1,-1]) {
      g.save();
      g.scale(flip,1);
      const metal = g.createLinearGradient(4,-9,14,11);
      metal.addColorStop(0,light);
      metal.addColorStop(.28,base);
      metal.addColorStop(.7,base);
      metal.addColorStop(1,'#171d4b');
      paint(wing,metal,friendly ? '#adf9ff' : '#ff8b94');
      paint('M4 -8 L17 2 L11 3 L5 12 Z',armor);
      paint('M6 -3 L16 3 L12 4 L7 8 Z',base,null);
      paint('M7 -10 L10 -6 L10 12 L6 12 Z','#1c295b');
      paint('M7 -9 L9 -5 L9 6 L7 9 Z',armor,null);
      paint('M6 10 H10 V12 H6 Z',light,null);
      if (type === 'boss' || type === 'bomber') {
        paint('M12 -10 L18 -7 L18 6 L14 9 L12 3 Z','#241d49','#e17565');
        paint('M14 -6 L16 -5 V4 L14 5 Z',light,null);
        for (let i = 0; i < 3; i++) g.fillRect(19,i*2-3,2,1);
      }
      g.restore();
    }
    paint('M0 -23 Q7 -14 6 3 L4 13 L0 16 L-4 13 L-6 3 Q-7 -14 0 -23',armor);
    paint('M0 -22 Q7 -9 5 3 L3 13 L0 15 Z',friendly ? '#91aae6' : '#36254d',null);
    paint('M0 -22 L3 -13 L0 -14 L-3 -13 Z',base,null);
    paint('M0 -13 Q5 -9 4 -2 L0 3 L-4 -2 Q-5 -9 0 -13',base);
    paint('M0 -12 Q3 -9 3 -4 L0 -2 L-3 -4 Q-3 -9 0 -12',light,null);
    paint('M0 -11 L-2 -5 L0 -6 Z','#fff',null);
    paint('M-4 6 L0 9 L4 6 L3 12 L0 14 L-3 12 Z',base,null);
    cache[type] = img;
    return img;
  }

  function ship(ctx, type, x, y, scale, time, enemy = false, bank = 0) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate((enemy ? Math.PI : 0) + bank);
    ctx.scale(scale,scale);
    ctx.fillStyle = models[type][1];
    for (const dx of [-8,8]) {
      const length = 10 + 3*Math.sin(time*32+dx);
      ctx.beginPath();
      ctx.moveTo(dx-2,12);
      ctx.lineTo(dx,12 + length);
      ctx.lineTo(dx+2,12);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillRect(dx-1,12,2,4);
      ctx.fillStyle = models[type][1];
    }
    ctx.drawImage(hull(type),-30,-30,60,60);
    ctx.restore();
  }

  function glow(ctx,x,y,r,color) {
    const bloom = ctx.createRadialGradient(x,y,0,x,y,r);
    bloom.addColorStop(0,color);
    bloom.addColorStop(1,color+'00');
    ctx.fillStyle = bloom;
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  function disc(ctx,x,y,r,color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fill();
  }
  function round(ctx,b) {
    glow(ctx,b.x,b.y,b.r*2.7,b.color);
    ctx.save();
    ctx.translate(b.x,b.y);
    ctx.rotate(b.angle);
    if (b.shape === 'needle') {
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.moveTo(0,-16);
      ctx.lineTo(5,0);
      ctx.lineTo(0,7);
      ctx.lineTo(-5,0);
      ctx.fill();
    }
    disc(ctx,0,0,b.r+1,b.color);
    disc(ctx,0,0,b.r-1,'#fffad2');
    if (b.shape === 'ring') disc(ctx,0,0,b.r-3,'#be2067');
    ctx.restore();
  }
  return { ship, glow, disc, round };
})();
