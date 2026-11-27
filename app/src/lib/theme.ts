// Světlý / tmavý vzhled. Volba platí pro tohle zařízení (localStorage), výchozí je světlý.
export type ThemeChoice = 'light' | 'dark' | 'system';

const KEY = 'rule-theme';
const PAPER = { light: '#FFF7E8', dark: '#151B1F' };
const media = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : undefined;

export function getTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* soukromý režim apod. */
  }
  return 'light';
}

function apply(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && !!media?.matches);
  const root = document.documentElement;
  if (dark) root.dataset.theme = 'dark';
  else delete root.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? PAPER.dark : PAPER.light);
}

export function setTheme(choice: ThemeChoice) {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* volba pak vydrží jen do zavření */
  }
  apply(choice);
}

export function initTheme() {
  apply(getTheme());
  media?.addEventListener?.('change', () => {
    if (getTheme() === 'system') apply('system');
  });
}
