// Keep the template's sticky photo panel in sync with the numbered spaces.
// Crossfades keep the entire source photo visible instead of clipping it into strips.
const spaces = document.querySelector('#round');
if (spaces) {
  const steps = [...spaces.querySelectorAll('.rd-step')];
  const shots = [...spaces.querySelectorAll('.rd-shot')];
  const aside = spaces.querySelector('.rd-aside');
const backdrop = document.createElement('div');
backdrop.className = 'spaces-backdrop';
backdrop.setAttribute('aria-hidden', 'true');
spaces.prepend(backdrop);
  let active = -1, frame = 0;
  function update() {
    frame = 0;
    const mobile = matchMedia('(max-width: 899px)').matches;
    const line = mobile ? Math.max(innerHeight * .60, aside.getBoundingClientRect().bottom + 60) : innerHeight * .5;
    let next = 0;
    steps.forEach((step, i) => {
      if (step.getBoundingClientRect().top <= line) next = i;
    });
    if (next === active) return;
    active = next;
    shots.forEach((shot, i) => {
      shot.toggleAttribute('data-active', i === active);
      shot.setAttribute('aria-hidden', String(i !== active));
    });
  }
  function queue() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  document.fonts?.ready.then(queue);
  update();
}
