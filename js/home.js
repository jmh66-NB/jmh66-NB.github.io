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
})();
