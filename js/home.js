(() => {
  const filters = document.querySelector('.filters');
  const buttons = filters.querySelectorAll('button');
  const slots = Array.from(document.querySelectorAll('.game-slot'));
  const surprise = document.getElementById('surprise');

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const category = button.dataset.filter;
      for (const item of buttons) item.setAttribute('aria-pressed', String(item === button));
      for (const slot of slots) {
        slot.hidden = category !== 'all' && slot.dataset.category !== category;
      }
    });
  }
  surprise.addEventListener('click', () => {
    const pool = slots.filter(slot => !slot.hidden);
    const card = pool[Math.floor(Math.random() * pool.length)];
    card.querySelector('.card-link').click();
  });

  filters.hidden = false;
  surprise.hidden = false;
})();
