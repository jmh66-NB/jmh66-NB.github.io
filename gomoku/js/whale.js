// 大肥鱼的人机对局台词与落子演出。棋局只由 game.js 提交。
(() => {
  'use strict';
  const AI = window.GomokuAI;
  const byId = id => document.getElementById(id);
  const card = byId('fish-card');
  const portrait = byId('portrait');
  const speech = byId('fish-speech');
  const pat = byId('pat');
  const banter = byId('banter');
  const review = byId('review');
  const runner = byId('runner');
  const sprite = runner.querySelector('.whale');
  const splash = byId('splash');
  const board = byId('board');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const sheet = new Image();
  sheet.src = 'assets/run.webp';
  const coord = p => String.fromCharCode(65 + p.col) + (p.row + 1);
  const same = (a,b) => a.row === b.row && a.col === b.col;

  // 分别检查黑棋落子前、白棋落子后的所有一手胜点，包括中间有空位的四子。
  function wins(grid, side) {
    const result = [];
    for (const [row,col] of AI.getCandidateMoves(grid)) {
      if (AI.isWinningMove(grid,row,col,side)) result.push({row,col});
    }
    return result;
  }

  // 新落子是否组成两端空、至少一端还可再伸一格的直三。
  function openThree(grid,point,side) {
    return AI.DIRECTIONS.some(([dr,dc]) => {
      const cell = n => grid[point.row+n*dr]?.[point.col+n*dc];
      let l = -1, r = 1;
      while (cell(l) === side) l--;
      while (cell(r) === side) r++;
      return r-l === 4 && cell(l) === AI.EMPTY && cell(r) === AI.EMPTY &&
        (cell(l-1) === AI.EMPTY || cell(r+1) === AI.EMPTY);
    });
  }

  function readTurn(grid, black, white, count) {
    const before = grid.map(row => row.slice());
    before[black.row][black.col] = AI.EMPTY;
    before[white.row][white.col] = AI.EMPTY;
    const chances = wins(before,AI.BLACK);
    const dangers = wins(before,AI.WHITE);
    const b = coord(black), w = coord(white);
    const line = AI.getWinningLine(grid,white.row,white.col,AI.WHITE);
    const answer = (kind,face,text,detail,point = white) => ({kind,face,text,detail,point});

    if (chances.length) {
      const missed = coord(chances[0]);
      return answer('missed',30, line ? '能赢都让给我？那这局我收下啦！' : '咦，送到手的五连都不要？你还想多陪我下几手呀？',
        '刚才黑子放在 ' + missed + ' 就赢了。你偏偏挑了 ' + b + '～', chances[0]);
    }
    if (line) {
      if (dangers.length === 1) {
        return answer('ignored',31,'我都连了四颗啦，你还敢跑去 ' + b + '？嘿嘿，五连！',
          '刚才只要堵住 ' + w + '，我的第五颗就放不下啦。');
      }
      return answer('forced',5,'这回我有两处能赢。你一个人哪守得过来呀。',
        '刚才 ' + dangers.map(coord).join('、') + ' 都能连五，得再往前看一手。');
    }
    if (AI.isBoardFull(grid)) return answer('draw',8,'满盘啦。平分一条小鱼干，怎么样？','棋盘都挤满了，你我谁也没连上五颗。');
    if (dangers.some(p => same(p,black))) {
      return answer('defend',11,'哎！你怎么知道我正要跑去 ' + b + '？',
        '你封住了 ' + b + '，不然我就能在这儿连五。',black);
    }
    const attacks = wins(grid,AI.WHITE);
    const threats = wins(grid,AI.BLACK);
    if (attacks.length > 1 && !threats.length) {
      return answer('fork',30,'嘿嘿，一颗黑子能分成两颗用吗？我可有两个地方能赢。',
        '我这手下在 ' + w + '，给自己留了不止一个连五的位置。');
    }
    before[black.row][black.col] = AI.BLACK;
    if (AI.isWinningMove(before,white.row,white.col,AI.BLACK)) {
      return answer('block',9,'差一点就被你偷到第五颗了。这里我先占啦！',
        '如果 ' + w + ' 换成你的黑子，就能连五。');
    }
    if (!threats.length && !openThree(before,black,AI.BLACK)) {
      if (attacks.length && !wins(before,AI.WHITE).length) {
        return answer('four',31,'我的四颗排好队啦。还要去别处散步吗？',
          '我补在 ' + w + '，再有一手就能连五。你可别只盯着红点哦。');
      }
      if (openThree(grid,white,AI.WHITE) && Math.max(Math.abs(black.row-white.row),Math.abs(black.col-white.col)) > 3) {
        return answer('away',30,'你在 ' + b + ' 度假呀？等你回来，我这儿都连三了。',
          '我落在 ' + w + '，三颗白子两头都是空的。');
      }
    }
    if (count === 2) return answer('opening',3,b === 'H8' ? '一上来就占天元？让我瞧瞧你的后招。' : '你挑了 ' + b + ' 呀。那我就在这儿安家。','黑子在 ' + b + '，我抱着白子跑到了 ' + w + '。');
    const lines = [
      [10,'你看的是横线，还是那条斜线呀？'],
      [0,'我把尾巴收好啦，你慢慢看。'],
      [4,'啪嗒！这颗白子就住 ' + w + ' 了。'],
      [30,'别光顾着看我跑步呀，棋盘也看一眼。'],
      [2,'换你啦。这次猜得到我在想什么吗？'],
      [0,'你落在 ' + b + '，那我也有主意啦。'],
    ];
    return answer('play',...lines[(count / 2 - 2) % lines.length],'你刚下在 ' + b + '，我回在 ' + w + '。红点就是我的脚印。');
  }

  let last, faceTimer, blinkTimer, taps = 0, chats = 0, replies = 0;
  function frame(el, index) {
    el.classList.toggle('action-sheet',index >= 16);
    el.style.backgroundPosition = ((index % 4)*100/3) + '% ' + (Math.floor(index%16/4)*100/3) + '%';
  }
  function say(face,text) {
    clearTimeout(faceTimer);
    clearTimeout(blinkTimer);
    speech.textContent = text;
    frame(portrait,face >= 16 && !sheet.naturalWidth ? 4 : face);
    faceTimer = setTimeout(function idle() {
      frame(portrait,0);
      if (!reduced.matches) blinkTimer = setTimeout(() => {
        frame(portrait,1);
        faceTimer = setTimeout(idle,130);
      },4200);
    },2800);
  }
  function show(event) {
    last = event;
    card.dataset.reaction = event.kind;
    banter.textContent = ['ignored','fork','missed','away','four'].includes(event.kind) ? '别得意！' :
      event.kind === 'lost' ? '服了吧？' : '放马过来';
    review.textContent = event.detail ? '刚才那手？' : '聊两句';
    say(event.face,event.text);
  }
  function idle(kind) {
    const turns = {
      hello:[3,'你先来。输了可别怪我尾巴挡了你的视线哦。'],
      reset:[4,'又见面啦。这回我要认真一点点！'],
      undo:[9,'好嘛，退回去。这次可要想好再放哦。'],
      lost:[9,'唔……你赢了。再下一局，我要把面子赢回来！'],
    };
    const [face,text] = turns[kind];
    show({kind,face,text});
  }
  function interact(highlight) {
    pat.onclick = () => {
      const lines = [[8,'唔……再摸一下。就一下哦。'],[9,'摸头也不能换我放水！'],[15,'哼哼，铁盆防御！这下摸不到了吧？']];
      say(...lines[taps++ % lines.length]);
    };
    banter.onclick = () => {
      if (last.kind === 'lost') return say(9,'服、服了……你倒是给我留一颗小鱼干呀。');
      const lines = [[30,'口气这么大，让我看看你的棋也有多厉害～'],[31,'好呀，谁输谁负责洗棋子！'],[7,'等我甩甩尾巴。来，接招！']];
      say(...lines[replies++ % lines.length]);
    };
    review.onclick = () => {
      if (last.detail) {
        highlight(last.point);
        say(10,last.detail);
      } else {
        const lines = [[12,'猜猜我的口袋里装的什么？'],[13,'是小鱼干！可别把它当棋子放上去。'],[10,'想摸摸我的头？手上没沾鱼干屑吧？']];
        say(...lines[chats++ % lines.length]);
      }
    };
    idle('hello');
  }
  function lock(active) {
    pat.disabled = banter.disabled = review.disabled = active;
  }

  // 角色和对话共用棋盘的木边。宽屏沿行移动，窄屏沿列移动并向空旷一侧展开。
  let resting = null;
  function align(row,col) {
    card.style.setProperty('--row', (100*row)+'%');
    card.style.setProperty('--col', (100*col)+'%');
    card.classList.toggle('right',col > .5);
  }
  function dock(point,geometry) {
    const {margin,cell} = geometry(1);
    resting = point ? {row:margin+point.row*cell,col:margin+point.col*cell} : {row:.5,col:.1};
    align(resting.row,resting.col);
  }
  let animation, rippleTimer, loadingTimer;
  function cancel() {
    cancelAnimationFrame(animation);
    clearTimeout(loadingTimer);
    clearTimeout(rippleTimer);
    runner.hidden = splash.hidden = true;
    if (resting) align(resting.row,resting.col);
    portrait.style.visibility = '';
    lock(false);
  }
  function think() {
    cancel();
    lock(true);
    card.dataset.reaction = 'think';
    say(10,'让我瞧瞧……');
  }
  function run(move,geometry,place,ready,waits = 0) {
    // 首次加载稍等动作图，弱网或缺图时仍能继续对局。
    if (!sheet.complete && !reduced.matches && !document.hidden && waits < 10) {
      loadingTimer = setTimeout(() => run(move,geometry,place,ready,waits+1),80);
      return;
    }
    if (reduced.matches || !sheet.naturalWidth || document.hidden) {
      dock(move,geometry);
      place();
      lock(false);
      ready();
      return;
    }
    const source = pat.getBoundingClientRect();
    const from = resting;
    const {margin,cell} = geometry(1);
    const to = {row:margin+move.row*cell,col:margin+move.col*cell};
    const target = board.getBoundingClientRect();
    const time = Math.min(720, 480 + 0.35 * Math.hypot(
      source.x + source.width/2 - target.x - target.width/2,
      source.y + source.height/2 - target.y - target.height/2));
    const ox = (source.x + source.width/2 - target.x)/target.width;
    const oy = (source.y + source.height/2 - target.y)/target.height;
    const start = performance.now();
    let placed = false;
    portrait.style.visibility = 'hidden';
    runner.hidden = false;
    const calls = ['借过借过，我来放白子啦！','这颗我来送！','小心尾巴，借个道～','等我跑过去……'];
    speech.textContent = calls[(move.row + move.col) % calls.length];

    function step(now) {
      // 逐帧用当前棋盘和头像的位置，手机转屏、滚动后仍然对准交叉点。
      const rect = board.getBoundingClientRect();
      const t = Math.max(0,now-start);
      const phase = t-time;
      const run = phase < 0;
      const parking = phase >= 305;
      if (run) {
        const f = t/time;
        align(from.row + (to.row-from.row)*f, from.col + (to.col-from.col)*f);
      } else if (!placed) align(to.row,to.col);
      const home = run ? source : pat.getBoundingClientRect();
      const g = geometry(rect.width);
      const x = rect.left + g.margin + move.col*g.cell;
      const y = rect.top + g.margin + move.row*g.cell;
      const size = Math.min(114,Math.max(66,g.cell*3.55));
      const hx = run ? rect.x + ox*rect.width : home.left + home.width/2;
      const hy = run ? rect.y + oy*rect.height : home.top + home.height/2;
      const dir = move.col >= 13 ? 1 : move.col < 2 || ox >= to.col ? -1 : 1;
      // 第 11 帧白子中心在图格的 (75%, 88%)。
      const tx = x - dir*size*.25, ty = y - size*.38;
      const p = run ? t/time : parking ? 1-Math.min(1,(phase-305)/220) : 1;
      const dx = hx + (tx-hx)*p;
      const dy = hy + (ty-hy)*p - Math.sin(Math.PI*p)*(parking?60:22)
        - (run ? Math.abs(Math.sin(t*Math.PI/175))*size*.065 : 0);
      const index = run ? Math.floor(t/52)%8 : phase<50 ? 8 : phase<110 ? 9 :
        phase<235 ? 10 : phase<265 ? 11 : parking ? 13 : 12;
      frame(sprite,16+index);
      runner.dataset.phase = run ? 'run' : parking ? 'park' : 'place';
      runner.dataset.frame = index;
      const facing = parking ? (hx>tx?1:-1) : run && p < .92 ? (hx>x?-1:1) : dir;
      const scale = (size + (home.width-size)*Math.max(0,1-p*4))/100;
      runner.style.transform = 'translate3d('+(dx-50)+'px,'+(dy-50)+'px,0) scale('+facing*scale+','+scale+')';
      if (!placed && phase >= 235) {
        placed = true;
        dock(move,geometry);
        place();
        splash.style.cssText = 'left:'+x+'px;top:'+y+'px;width:'+g.cell+'px';
        splash.hidden = false;
        rippleTimer = setTimeout(() => { splash.hidden = true; },380);
      }
      if (phase < 525) animation = requestAnimationFrame(step);
      else {
        runner.hidden = true;
        portrait.style.visibility = '';
        lock(false);
        ready();
      }
    }
    animation = requestAnimationFrame(step);
  }
  window.GomokuWhale = {interact,think,run,cancel,idle,readTurn,show,coord,dock};
})();
