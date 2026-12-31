// 保留各游戏原有的节点与事件，桌面端把常用操作放在棋盘旁边。
(() => {
  'use strict';
  const game = document.body.dataset.game;
  const stage = document.querySelector('#game-stage > div');
  const find = selector => document.querySelector(selector);
  const hints = {
    snake: ['林间觅食', '方向键或 WASD 转向，空格暂停。别撞墙，也别咬到自己。'],
    planes: ['星际突围', '移动鼠标、拖动战机或用 WASD 躲避弹幕，战机会自动开火。'],
    memory: ['星光序列'],
    minesweeper: ['海岛排雷', '数字表示周围八格的雷数。右键或开启插旗模式标记地雷。'],
    chess: ['楚河汉界', '将死或困毙对手即可获胜。'],
    tictactoe: ['三子连线'],
    sokoban: ['林间仓库', '用方向键或 WASD 推动木箱。箱子只能推，不能拉。'],
    '2048': ['叠出 2048'],
  };
  const [title, hint] = hints[game];
  find('.game-back').textContent = '← 鸡米花游戏网';
  find('.game-nav-link').textContent = '🏆 鸡米花总榜';
  const side = document.createElement('aside');
  side.className = 'console-side';
  side.innerHTML = '<div class="cover"><img alt="" src="../assets/arcade/'+game+'.webp"><b>'+title+'</b></div>';
  const panel = document.createElement('div');
  panel.className = 'console-controls';
  side.append(panel);
  const goal = document.createElement('p');
  goal.className = 'goal';
  goal.textContent = hint;
  const tabs = find('.game-board-tabs');
  if (tabs && game !== 'sokoban') {
    tabs.querySelectorAll('button').forEach(button => {
      button.textContent = button.textContent.split('·').pop().trim();
    });
    panel.append(tabs);
  }
  const field = document.createElement('div');
  field.className = 'play-field';
  const move = (parent, ...selectors) => {
    for (const selector of selectors) {
      const el = stage.querySelector(selector);
      if (el) parent.append(el);
    }
  };
  if (game === '2048') {
    move(panel,'.g2048-tabs','.g2048-scores','.g2048-actions');
    move(field,'#g-play','#g-puzzles');
    stage.querySelector('.g2048-bar').remove();
  } else {
    move(field, '.game-info-row','#g-wrap','.ttt-shell','.mem-shell','.ms-scroll','.mem-progress');
    if (game === 'sokoban' || game === 'chess') move(field,'#g-board');
    move(panel, '#g-levels','.game-controls','.game-dpad');
  }
  if (hint) panel.append(goal);
  if (game !== '2048') move(panel,'#g-msg');
  const best = find('.game-best-box');
  const jump = document.createElement('a');
  jump.href = '#game-hud';
  jump.textContent = '查看排名 ↓';
  best.append(jump);
  panel.append(best);
  stage.prepend(field,side);
  stage.classList.add('console');
  find('#g-msg').setAttribute('role','status');
  if (game === '2048') {
    const update = () => side.classList.toggle('choosing', find('#g-play').hidden);
    new MutationObserver(update).observe(find('#g-play'),{attributes:true,attributeFilter:['hidden']});
    update();
  }
})();
