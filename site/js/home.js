(() => {
  const filters = document.querySelector('.filters');
  const buttons = filters.querySelectorAll('button');
  const allSlots = Array.from(document.querySelectorAll('.game-slot'));
  const slots = allSlots.filter((slot) => !slot.classList.contains('game-placeholder'));
  const placeholders = allSlots.filter((slot) => slot.classList.contains('game-placeholder'));
  const surprise = document.getElementById('surprise');
  const stats = document.getElementById('hero-stats');

  if (stats) stats.textContent = `${slots.length} 款小游戏`;

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const category = button.dataset.filter;
      for (const item of buttons) item.setAttribute('aria-pressed', String(item === button));
      for (const slot of slots) slot.hidden = category !== 'all' && slot.dataset.category !== category;
      for (const slot of placeholders) slot.hidden = category !== 'all';
    });
  }
  surprise.addEventListener('click', () => {
    const pool = slots.filter((slot) => !slot.hidden);
    const card = pool[Math.floor(Math.random() * pool.length)];
    if (card) card.querySelector('.card-link').click();
  });

  filters.hidden = false;
  surprise.hidden = false;

  // 五子棋双人联机下架期间：首页不露出联机入口，卡片只宣传人机对战（恢复时把 config.js 开关改回 true 即可）。
  if (window.WEATHER_CONFIG?.gomokuOnline !== true) {
    const heroOnline = document.querySelector('.hero-actions a[href="./gomoku/?mode=online"]');
    if (heroOnline) {
      heroOnline.href = './gomoku/';
      for (const node of heroOnline.childNodes) {
        if (node.nodeType === 3 && node.textContent.includes('双人五子棋')) {
          node.textContent = node.textContent.replace('双人五子棋', '人机五子棋');
        }
      }
    }
    const gomokuCard = document.querySelector('#game-grid .game-slot a.card-link[href="./gomoku/"]');
    const gomokuDesc = gomokuCard && gomokuCard.querySelector('p');
    if (gomokuDesc) gomokuDesc.textContent = '五子棋 · 人机对战';
    const gomokuBoardLink = document.querySelector('.board-link[href="./leaderboard.html?board=gomoku:online#boards"]');
    if (gomokuBoardLink) gomokuBoardLink.href = './leaderboard.html?board=gomoku:easy#boards';
  }
})();
