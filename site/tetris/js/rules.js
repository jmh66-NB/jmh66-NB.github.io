// 方块用固定方形包围盒表示，旋转时保留轴心。坐标向右、向下为正。
const BlockRules = (() => {
  'use strict';
  const COLS = 10, ROWS = 20;
  const shapes = [
    ['0000','1111','0000','0000'], ['11','11'], ['010','111','000'],
    ['100','111','000'], ['001','111','000'], ['110','011','000'], ['011','110','000'],
  ];
  const rotations = shapes.map(rows => {
    const result = [];
    for (let i = 0; i < 4; i++) {
      const cells = [];
      rows.forEach((row, y) => [...row].forEach((v, x) => {
        if (v === '1') cells.push([x, y]);
      }));
      result.push(cells);
      rows = rows.map((_, x) => rows.map(row => row[x]).reverse().join(''));
    }
    return result;
  });
  // 顺时针 0→1、1→2、2→3、3→0。逆时针沿相反路径尝试偏移。
  const kicks = [
    [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
    [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
    [[0,0],[1,0],[1,-1],[0,2],[1,2]],
    [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  ];
  const barKicks = [
    [[0,0],[-2,0],[1,0],[-2,1],[1,-2]],
    [[0,0],[-1,0],[2,0],[-1,-2],[2,1]],
    [[0,0],[2,0],[-1,0],[2,-1],[-1,2]],
    [[0,0],[1,0],[-2,0],[1,2],[-2,-1]],
  ];
  const cells = p => rotations[p.type][p.turn];
  const emptyRow = () => Array(COLS).fill(-1);

  class Round {
    constructor(random = Math.random) {
      this.random = random;
      this.grid = Array.from({length: ROWS}, emptyRow);
      this.queue = [];
      this.held = null;
      this.usedHold = this.over = false;
      this.score = this.lines = this.combo = 0;
      this.spawn(this.next());
    }
    get level() { return 1 + Math.floor(this.lines / 10); }
    get speed() { return Math.max(90, 650 - (this.level - 1) * 60); }
    next() {
      if (this.queue.length <= 3) {
        const bag = shapes.map((_, i) => i);
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(this.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        this.queue.push(...bag);
      }
      return this.queue.shift();
    }
    spawn(type) {
      this.piece = { type, turn: 0, x: type === 1 ? 4 : 3, y: 0 };
      this.gravity = this.lock = this.resets = 0;
      this.over = !this.fits(this.piece);
    }
    fits(p) {
      return cells(p).every(([dx,dy]) => {
        const x = p.x + dx, y = p.y + dy;
        return x >= 0 && x < COLS && y < ROWS && (y < 0 || this.grid[y][x] === -1);
      });
    }
    get grounded() { return !this.fits({...this.piece, y: this.piece.y + 1}); }
    landing() {
      const ghost = {...this.piece};
      while (this.fits({...ghost, y: ghost.y + 1})) ghost.y++;
      return ghost;
    }
    adjust(candidate) {
      if (this.over || !this.fits(candidate)) return false;
      if (this.grounded && this.resets < 15) {
        this.lock = 0;
        this.resets++;
      }
      this.piece = candidate;
      return true;
    }
    rotate(direction = 1) {
      const p = this.piece;
      if (p.type === 1) return false;
      const turn = (p.turn + direction + 4) % 4;
      const offsets = (p.type === 0 ? barKicks : kicks)[direction === 1 ? p.turn : turn];
      return offsets.some(([dx,dy]) => this.adjust({
        ...p, turn, x: p.x + dx * direction, y: p.y + dy * direction,
      }));
    }
    move(dx) { return this.adjust({...this.piece, x: this.piece.x + dx}); }
    down() {
      if (this.over || this.grounded) return false;
      this.piece.y++;
      this.gravity = 0;
      this.lock = 0;
      return true;
    }
    hold() {
      if (this.usedHold || this.over) return false;
      const type = this.held ?? this.next();
      this.held = this.piece.type;
      this.usedHold = true;
      this.spawn(type);
      return true;
    }
    tick(ms) {
      if (this.over) return;
      if (this.grounded) {
        this.lock += ms;
        if (this.lock >= 500) return this.drop();
      } else {
        this.gravity += ms;
        if (this.gravity >= this.speed) {
          const rest = this.gravity - this.speed;
          this.down();
          this.gravity = rest;
        }
      }
    }
    drop() {
      if (this.over) return;
      const landed = this.landing();
      const blocks = cells(landed).map(([dx,dy]) => [landed.x + dx, landed.y + dy]);
      if (blocks.some(([,y]) => y < 0)) { this.over = true; return; }
      for (const [x,y] of blocks) this.grid[y][x] = landed.type;
      const cleared = [];
      this.grid = this.grid.filter((row, y) => {
        if (row.includes(-1)) return true;
        cleared.push({y, row});
        return false;
      });
      const count = cleared.length;
      while (this.grid.length < ROWS) this.grid.unshift(emptyRow());
      this.lines += count;
      this.combo = count ? this.combo + 1 : 0;
      // 与原来的经典榜一致，连击和速降仅提供反馈，不额外计分。
      const points = [0, 100, 300, 500, 800][count] * this.level;
      this.score += points;
      this.usedHold = false;
      this.spawn(this.next());
      return {landed, cleared, points};
    }
  }
  return {Round, cells, COLS, ROWS};
})();
if (typeof module !== 'undefined') module.exports = BlockRules;
