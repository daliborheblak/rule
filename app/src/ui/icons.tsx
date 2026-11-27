// Ikony aplikace: jednoduché tahové SVG v barvě textu.
type P = { size?: number; stroke?: number; fill?: string; className?: string };

function Svg(props: P & { children: React.ReactNode }) {
  return (
    <svg
      width={props.size ?? 22}
      height={props.size ?? 22}
      viewBox="0 0 24 24"
      fill={props.fill ?? 'none'}
      stroke="currentColor"
      strokeWidth={props.stroke ?? 2.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={props.className}
    >
      {props.children}
    </svg>
  );
}

export const IconSun = (p: P) => <Svg {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></Svg>;
export const IconList = (p: P) => <Svg {...p}><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1.2" /><circle cx="4.5" cy="12" r="1.2" /><circle cx="4.5" cy="18" r="1.2" /></Svg>;
export const IconChart = (p: P) => <Svg {...p}><path d="M5 20V11M12 20V4M19 20v-6" /></Svg>;
export const IconUser = (p: P) => <Svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></Svg>;
export const IconCheck = (p: P) => <Svg stroke={3} {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
export const IconChevron = (p: P) => <Svg stroke={2.6} size={18} {...p}><path d="M9 6l6 6-6 6" /></Svg>;
export const IconBack = (p: P) => <Svg stroke={2.8} size={20} {...p}><path d="M15 6l-6 6 6 6" /></Svg>;
export const IconDown = (p: P) => <Svg stroke={2.6} size={20} {...p}><path d="M6 9l6 6 6-6" /></Svg>;
export const IconUp = (p: P) => <Svg stroke={2.6} size={20} {...p}><path d="M6 15l6-6 6 6" /></Svg>;
export const IconPlus = (p: P) => <Svg stroke={3} {...p}><path d="M12 5v14M5 12h14" /></Svg>;
export const IconMinus = (p: P) => <Svg stroke={3} {...p}><path d="M5 12h14" /></Svg>;
export const IconSnow = (p: P) => <Svg {...p}><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" /></Svg>;
export const IconStar = (p: P) => <Svg {...p}><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" /></Svg>;
export const IconMedal = (p: P) => <Svg {...p}><circle cx="12" cy="15" r="5" /><path d="M8.5 3h7l-2 6.5h-3z" /></Svg>;
export const IconUnlock = (p: P) => <Svg {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 7.5-2" /></Svg>;
export const IconInfo = (p: P) => <Svg stroke={2.4} size={16} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></Svg>;
export const IconShrink = (p: P) => <Svg stroke={2.6} size={20} {...p}><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" /></Svg>;
export const IconFlame = (p: P) => (
  <svg width={p.size ?? 28} height={p.size ?? 28} viewBox="0 0 24 24" fill="#FFE7A0" stroke="#1C2B33" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 2.5c1.2 3.2 4.8 4.9 4.8 9.6a4.8 4.8 0 0 1-9.6 0c0-2 .9-3.3 1.9-4.4.3 1.6 1.2 2.6 2.2 2.9C10.9 8 11.1 5.2 12 2.5z" />
  </svg>
);

// Ikony a barvy návyků: z oblasti knihovny, jinak podle názvu (stabilně).
const HABIT_ICONS = {
  drop: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />,
  dumbbell: <path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12" />,
  lotus: <><path d="M12 20c-5 0-8-3-8-7 4 0 6 1.5 8 4 2-2.5 4-4 8-4 0 4-3 7-8 7z" /><path d="M12 17c-1.5-2-2-4-2-6 0-2 1-4 2-6 1 2 2 4 2 6 0 2-.5 4-2 6z" /></>,
  mountain: <path d="M3 20l6-10 4 6 3-4 5 8z" />,
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  shoe: <path d="M3 16c0-3 1-7 3-9 1 2 3 3 5 3l5 2c2 .8 5 1.5 5 4v2H3z" />,
  leaf: <path d="M5 19c0-8 6-14 15-14 0 9-6 15-14 15M5 19l7-7" />,
  phone: <><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 17h2" /></>,
  apple: <path d="M12 7c-1-2-3-2.5-4.5-2M12 7c4-2 8 1 7 6-.7 4-3 7-5 7-1 0-1.3-.5-2-.5s-1 .5-2 .5c-2 0-4.3-3-5-7-1-5 3-8 7-6z" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  book: <path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z M12 6v14" />,
};
type IconKey = keyof typeof HABIT_ICONS;

const BY_CATEGORY: Record<string, [IconKey, string]> = {
  Pohyb: ['dumbbell', 'var(--coral-soft)'],
  Spánek: ['moon', 'var(--sky-soft)'],
  Mysl: ['lotus', 'var(--lilac-soft)'],
  Digitální: ['phone', 'var(--sun-soft)'],
  Výživa: ['apple', 'var(--leaf-soft)'],
  Osobní: ['mountain', 'var(--sun-soft)'],
};
const BY_WORD: [RegExp, IconKey][] = [
  [/vod|pit|pít/i, 'drop'],
  [/klik|posil|cvič|dřep|sport/i, 'dumbbell'],
  [/medit|dech|mysl|vděč/i, 'lotus'],
  [/hard|těžk|nepříjem/i, 'mountain'],
  [/spán|spát|ulehn|postel/i, 'moon'],
  [/chůz|krok|běh|procház/i, 'shoe'],
  [/čt|kniha|knih/i, 'book'],
  [/ovoc|zelenin|jídl/i, 'apple'],
  [/sít|telefon|mobil/i, 'phone'],
  [/přírod|venku/i, 'leaf'],
];
// barva podle ikony, ať stejný druh návyku vypadá vždy stejně
const ICON_BG: Record<IconKey, string> = {
  drop: 'var(--sky-soft)', dumbbell: 'var(--coral-soft)', lotus: 'var(--lilac-soft)', mountain: 'var(--sun-soft)',
  moon: 'var(--sky-soft)', shoe: 'var(--coral-soft)', leaf: 'var(--leaf-soft)', phone: 'var(--sun-soft)',
  apple: 'var(--leaf-soft)', heart: 'var(--coral-soft)', book: 'var(--lilac-soft)',
};

export function habitLook(name: string, category?: string | null): { icon: IconKey; bg: string } {
  const word = BY_WORD.find(([re]) => re.test(name));
  if (word) return { icon: word[1], bg: ICON_BG[word[1]] };
  if (category && BY_CATEGORY[category]) return { icon: BY_CATEGORY[category][0], bg: BY_CATEGORY[category][1] };
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const icon = (['heart', 'leaf', 'book', 'mountain'] as IconKey[])[hash % 4];
  return { icon, bg: ICON_BG[icon] };
}

export function HabitIcon({ name, category, size = 44 }: { name: string; category?: string | null; size?: number }) {
  const look = habitLook(name, category);
  return (
    <span className="habit-ico" style={{ background: look.bg, width: size, height: size }} aria-hidden="true">
      <Svg size={Math.round(size * 0.52)} stroke={2.2}>{HABIT_ICONS[look.icon]}</Svg>
    </span>
  );
}

// Kroužek úspěšnosti: zelená ≥ 80 %, žlutá 50–80 %, korálová < 50 %.
export function SuccessRing({ pct, size = 48, label }: { pct: number | null; size?: number; label?: string }) {
  const r = size * 0.4;
  const c = 2 * Math.PI * r;
  const color = pct === null ? 'var(--edge-strong)' : pct >= 80 ? 'var(--leaf)' : pct >= 50 ? 'var(--amber)' : 'var(--red)';
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? (pct === null ? 'Zatím bez dat' : `Úspěšnost ${pct} %`)}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="var(--card)" stroke="var(--chip-bg)" strokeWidth={size * 0.125} />
      {pct !== null && (
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={size * 0.125} strokeLinecap="round"
          strokeDasharray={`${(c * pct) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      )}
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontFamily="Nunito, sans-serif" fontWeight="800"
        fontSize={size * 0.26} fill="var(--ink)">
        {pct === null ? '–' : pct}
      </text>
    </svg>
  );
}
