// Keep the template's sticky photo panel in sync with the numbered spaces.
// Crossfades keep the entire source photo visible instead of clipping it into strips.
const spaces = document.querySelector('#round');
if (spaces) {
  const steps = [...spaces.querySelectorAll('.rd-step')];
  const shots = [...spaces.querySelectorAll('.rd-shot')];
  const aside = spaces.querySelector('.rd-aside');
  const sequence = document.querySelector('.arrival-sequence');
  const opening = document.querySelector('#arrival');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let active = -1, frame = 0;
  function update() {
    frame = 0;
    const mobile = matchMedia('(max-width: 899px)').matches;
    if(sequence&&opening){
      const progress=Math.max(0,Math.min(1,-opening.getBoundingClientRect().top/Math.max(1,opening.offsetHeight)));
      const fade=Math.max(0,Math.min(1,(progress-.12)/.78));
      const end=Math.max(0,Math.min(1,-spaces.getBoundingClientRect().top/Math.max(1,innerHeight*.95)));
      sequence.style.setProperty('--arrival-fade',reducedMotion.matches?'0':String(fade*fade*(3-2*fade)));
      sequence.style.setProperty('--stage-opacity',reducedMotion.matches?'0':String(1-end));
    }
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
