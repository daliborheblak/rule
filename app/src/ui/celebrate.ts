// Malá oslava: konfety vystřelí kolem prvku (např. kolečka u návyku). Bez knihovny.
const COLORS = ['var(--sun)', 'var(--leaf)', 'var(--sky)', 'var(--coral)', 'var(--lilac)'];

export function confettiBurst(el: Element, count = 18) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const r = el.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'confetti';
  layer.style.left = `${r.left + r.width / 2}px`;
  layer.style.top = `${r.top + r.height / 2}px`;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
    const dist = 42 + Math.random() * 38;
    p.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    p.style.setProperty('--dy', `${Math.sin(angle) * dist - 14}px`);
    p.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 540)}deg`);
    p.style.background = COLORS[i % COLORS.length];
    p.style.animationDelay = `${Math.random() * 60}ms`;
    if (i % 3 === 0) p.style.borderRadius = '50%';
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 1100);
}
