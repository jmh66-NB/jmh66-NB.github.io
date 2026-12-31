// 从全部归位的局面反向拉箱。每一步都要求搬运工能走到拉箱位置并有地方后退。
const SokobanGenerator = (() => {
  'use strict';
  // 宽、高、箱数、内墙数、最少推动次数
  const levels = [
    [7,6,1,1,2], [7,6,1,2,3], [8,7,2,3,4], [8,7,2,4,5], [8,7,2,5,6],
    [9,8,3,6,8], [9,8,3,7,10], [10,9,3,9,12], [10,9,4,10,14], [11,10,4,13,16],
    // 第 11~16 关：场地更大、箱子更多，最少推动次数继续递增，最后一关要推 26 次
    [11,10,5,13,18], [11,11,5,15,20], [12,11,5,15,21],
    [12,11,5,13,22], [12,11,6,14,24], [12,12,6,16,26],
  ];

  // 不考虑墙和站位，枚举箱子与目标的所有配对（至多 4!），求总距离下界。
  function minimumDistance(boxes, goals, width) {
    let best = Infinity;
    function assign(i, used, total) {
      if (total >= best) return;
      if (i === boxes.length) { best = total; return; }
      const a = boxes[i];
      for (let j = 0; j < goals.length; j++) {
        if (used & (1 << j)) continue;
        const b = goals[j];
        const distance = Math.abs(a % width - b % width) + Math.abs(Math.floor(a/width) - Math.floor(b/width));
        assign(i+1, used | (1 << j), total+distance);
      }
    }
    assign(0,0,0);
    return best;
  }

  // 宽搜记录每个空位的来路。正向回放时据此重建两次推动之间的行走路线。
  function reach(floor, boxes, start, dirs) {
    const from = new Int16Array(floor.length).fill(-1);
    const queue = [start];
    from[start] = start;
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i];
      for (const d of dirs) {
        const next = at+d;
        if (floor[next] && from[next] < 0 && !boxes.includes(next)) {
          from[next] = at;
          queue.push(next);
        }
      }
    }
    return {from,queue};
  }

  function build(spec, random) {
    const [w,h,count,walls,pushes] = spec;
    const dirs = [-w,w,-1,1];
    const floor = new Uint8Array(w*h);
    const cells = [];
    for (let y = 1; y < h-1; y++) for (let x = 1; x < w-1; x++) cells.push(y*w+x);
    for (let i = cells.length-1; i > 0; i--) {
      const j = Math.floor(random()*(i+1));
      [cells[i],cells[j]] = [cells[j],cells[i]];
    }
    cells.length -= walls;
    for (const pos of cells) floor[pos] = 1;
    if (reach(floor,[],cells[0],dirs).queue.length !== cells.length) return null;
    const goals = cells.slice(0,count);
    const boxes = goals.slice();
    let player = cells[count];
    const pulls = [];
    for (let n = 1; n <= pushes; n++) {
      const {from} = reach(floor,boxes,player,dirs);
      const choices = [];
      for (let i = 0; i < count; i++) {
        const box = boxes[i];
        for (const d of dirs) {
          const to = box+d;
          const back = to+d;
          if (from[to] < 0 || !floor[back] || boxes.includes(back)) continue;
          boxes[i] = to;
          // 下界每次正好加一，反向路径又提供了相同推数的可行解。
          if (minimumDistance(boxes,goals,w) === n) {
            const priority = random() + (box === goals[i] ? 1 : 0);
            choices.push({i,d,to,back,priority});
          }
          boxes[i] = box;
        }
      }
      if (!choices.length) return null;
      const pull = choices.reduce((a,b) => a.priority > b.priority ? a : b);
      boxes[pull.i] = pull.to;
      player = pull.back;
      pulls.push(pull);
    }
    if (boxes.some(b => goals.includes(b))) return null;
    const starts = reach(floor,boxes,player,dirs).queue.filter(p => !goals.includes(p));
    player = starts[Math.floor(random()*starts.length)];
    const tiles = Array.from(floor, v => v ? ' ' : '#');
    for (const goal of goals) tiles[goal] = '.';
    for (const box of boxes) tiles[box] = '$';
    tiles[player] = '@';
    const lines = [];
    for (let y = 0; y < h; y++) lines.push(tiles.slice(y*w,(y+1)*w).join(''));

    // 从真实出生点正向走一遍，拒绝无路可走或推不到目标的地图。
    const solution = [];
    for (const {i,d,to,back} of pulls.reverse()) {
      const {from} = reach(floor,boxes,player,dirs);
      if (from[back] < 0 || boxes[i] !== to || !floor[to-d] || boxes.includes(to-d)) return null;
      const walk = [];
      for (let p = back; p !== player; p = from[p]) walk.push(p-from[p]);
      solution.push(...walk.reverse(),-d);
      player = to;
      boxes[i] = to-d;
    }
    if (!boxes.every(b => goals.includes(b))) return null;
    return {layout:lines.join('\n'),solution,pushes};
  }

  function generate(index, previous, seed = Math.floor(Math.random()*4294967296)) {
    // 每张图独立洗牌。可传入种子，在测试中重现同一批题。
    const random = () => {
      seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
      return seed/4294967296;
    };
    for (let attempt = 0; attempt < 200; attempt++) {
      // 极少数连续废图改用经过回放测试的种子序列，仍跳过上一张。
      if (attempt === 100) seed = 0;
      const puzzle = build(levels[index],random);
      if (puzzle && puzzle.layout !== previous) return puzzle;
    }
    throw new Error('未能生成可解关卡');
  }
  return {levels, generate};
})();
if (typeof module !== 'undefined') module.exports = SokobanGenerator;
