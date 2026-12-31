(() => {
  'use strict';
  // This service never gets an account token, email or display name.
  const base = window.WEATHER_CONFIG?.arcadeBase;
  const url = base && base + '/arcade';
  const key = 'arcade.player.v1';
  // 五子棋联机未开放时，榜单与入口不展示「好友联机」分榜（数据与接口保留）。
  const onlineEnabled = window.WEATHER_CONFIG?.gomokuOnline === true;
  const groups = [
    {group:'反应挑战', boards:[['eatkun','鸡你太美']]},
    {group:'五子棋 · 连五用子最少', boards:[['gomoku:online','好友联机'],['gomoku:easy','人机 · 简单'],['gomoku:normal','人机 · 普通']]},
    {group:'星蚀领域 · 单局击破', boards:[['starfall:normal','普通'],['starfall:hard','困难'],['starfall:extreme','星蚀']]},
    {group:'大肥鱼数字华容道 · 用时', boards:[
      ['xixi:3','浅海 3×3'],['xixi:4','深蓝 4×4'],['xixi:5','深渊 5×5'],['xixi:daily','每日挑战'],
    ]},
  ].map(group => ({
    ...group,
    boards: onlineEnabled ? group.boards : group.boards.filter(([key]) => key !== 'gomoku:online'),
  })).filter(group => group.boards.length > 0);
  const names = new Map(groups.flatMap(g=>g.boards));
  let id;
  function identity() {
    if (id) return id;
    try { id=localStorage.getItem(key); } catch {}
    if (!id || !/^[0-9a-f]{64}$/.test(id)) {
      id=Array.from(crypto.getRandomValues(new Uint8Array(32)), n=>n.toString(16).padStart(2,'0')).join('');
      try { localStorage.setItem(key,id); } catch {}
    }
    return id;
  }
  async function record(boardKey,value,room={},note=document.getElementById('rank-note')) {
    if (!url || !names.has(boardKey) || location.protocol==='file:') return;
    if (note) note.textContent='正在记录成绩…';
    // Preview builds must not submit synthetic results to production.
    if (location.hostname!=='jmh66-nb.github.io' && base==='https://gomoku-friends-jmh66.netlify.app/api') {
      if (note) note.textContent='本地试玩不计入公开榜';
      return;
    }
    try {
      const response=await fetch(url,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({player:identity(),boardKey,value,...room}),signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw Error();
      const result=await response.json();
      if (note) note.textContent=result.displayName+' · '+(result.rank?'个人最佳第 '+result.rank+' 名':'暂未进入前十');
    } catch {
      if (note) note.textContent='成绩暂未上传，请检查网络';
    }
  }
  let pending;
  function snapshot() {
    if(!url) return Promise.reject(Error('未配置分榜服务'));
    if(!pending) pending=fetch(url,{credentials:'omit',signal:AbortSignal.timeout(9000)})
      .then(r=>{if(!r.ok)throw Error();return r.json()})
      .catch(e=>{pending=null;throw e});
    return pending;
  }
  window.Arcade={record,snapshot,groups,names};
})();
