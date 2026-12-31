// 0 是空格。所有移动与提示都返回要移入空格的数字。
const TidePuzzle = (() => {
  'use strict';
  const goal = n => Array.from({length:n*n}, (_,i)=>(i+1)%(n*n));
  const solved = a => a.every((v,i)=>v===(i+1)%a.length);
  function neighbours(i,n) {
    const moves = [];
    if (i >= n) moves.push(i-n);
    if (i % n) moves.push(i-1);
    if (i % n < n-1) moves.push(i+1);
    if (i < n*(n-1)) moves.push(i+n);
    return moves;
  }
  function slide(a,v) {
    const hole = a.indexOf(0);
    const pos = a.indexOf(v);
    if (!neighbours(hole,Math.sqrt(a.length)).includes(pos)) return false;
    a[hole]=v;
    a[pos]=0;
    return true;
  }
  function distance(a) {
    const n = Math.sqrt(a.length);
    return a.reduce((s,v,i)=> v ? s+Math.abs((v-1)%n-i%n)+Math.abs(Math.floor((v-1)/n)-Math.floor(i/n)) : s,0);
  }
  const today = () => new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  function shuffle(n,seed) {
    let state = seed ?? Math.floor(Math.random()*4294967296);
    function random() {
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      return state/4294967296;
    }
    // 从还原局面合法滑动，禁止立即退回。剔除过于接近完成状态的开局。
    const a = goal(n);
    let hole = a.length-1, last=-1;
    const min = [0,0,0,9,23,41][n];
    const steps = n*n*n;
    for (let k=0; k<steps || distance(a)<min; k++) {
      const options = neighbours(hole,n).filter(i=>i!==last);
      const pos = options[Math.floor(random()*options.length)];
      a[hole]=a[pos];
      a[pos]=0;
      last=hole;
      hole=pos;
    }
    return a;
  }

  // 逐层还原一行和一列。每条边最后两块一起规划，避免封死角落。
  // 广搜只需跟踪空格与当前目标块的位置，其余数字可以自由置换。
  function plan(input) {
    const a=input.slice(), n=Math.sqrt(a.length);
    const path=[], locked=new Set();
    const adjacent=a.map((_,i)=>neighbours(i,n));
    function place(goals) {
      if (!goals.every(i=>a[i]===i+1)) {
        const start=[a.indexOf(0),...goals.map(i=>a.indexOf(i+1))];
        const queue=[{pos:start,parent:-1}];
        const seen=new Set([start.join()]);
        let found=-1;
        for (let k=0;k<queue.length;k++) {
          const {pos}=queue[k];
          if (goals.every((g,i)=>pos[i+1]===g)) {found=k;break;}
          for (const dest of adjacent[pos[0]]) {
            if (locked.has(dest)) continue;
            const next=pos.map((v,i)=>i===0 ? dest : v===dest ? pos[0] : v);
            const key=next.join();
            if (seen.has(key)) continue;
            seen.add(key);
            queue.push({pos:next,parent:k});
          }
        }
        if(found<0) throw Error('棋局无法还原');
        const route=[];
        while(found>0) {
          route.push(queue[found].pos[0]);
          found=queue[found].parent;
        }
        for(const i of route.reverse()){
          const tile=a[i];
          path.push(tile);
          slide(a,tile);
        }
      }
      goals.forEach(i=>locked.add(i));
    }
    function edge(cells) {
      for(const i of cells.slice(0,-2)) place([i]);
      place(cells.slice(-2));
    }
    for(let k=0;k<n-2;k++){
      edge(Array.from({length:n-k},(_,i)=>k*n+k+i));
      edge(Array.from({length:n-k-1},(_,i)=>(k+1+i)*n+k));
    }
    place([n*n-n-2,n*n-n-1,n*n-2]);
    return path;
  }
  return {goal,solved,neighbours,slide,distance,shuffle,plan,today};
})();
if(typeof module!=='undefined') module.exports=TidePuzzle;
