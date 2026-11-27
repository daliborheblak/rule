// Lenochod Lazy v pěti náladách (jednoduché SVG, později nahraditelné ilustracemi).
export type Mood = 'content' | 'teasing' | 'calm' | 'celebrating' | 'sleeping';

const FUR = '#c4a882';
const FACE = '#ecdcc0';
const PATCH = '#8a6a4c';
const DARK = '#3f2f22';

export function Lazy({ mood, size = 96 }: { mood: Mood; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={LABEL[mood]}>
      {mood === 'celebrating' && <Confetti />}
      <circle cx="60" cy="64" r="44" fill={FUR} stroke="#1C2B33" strokeWidth="3" />
      <ellipse cx="60" cy="67" rx="33" ry="28" fill={FACE} />
      {/* tmavé pruhy kolem očí */}
      <ellipse cx="45" cy="62" rx="12" ry="7" fill={PATCH} transform="rotate(-12 45 62)" />
      <ellipse cx="75" cy="62" rx="12" ry="7" fill={PATCH} transform="rotate(12 75 62)" />
      <Eyes mood={mood} />
      <ellipse cx="60" cy="74" rx="5" ry="3.5" fill={DARK} />
      <Mouth mood={mood} />
      {mood === 'sleeping' && (
        <g fill={DARK} fontFamily="sans-serif" fontWeight="700">
          <text x="92" y="30" fontSize="14">z</text>
          <text x="102" y="18" fontSize="18">Z</text>
        </g>
      )}
    </svg>
  );
}

const LABEL: Record<Mood, string> = {
  content: 'Lazy, spokojený',
  teasing: 'Lazy, popichuje',
  calm: 'Lazy, v klidu',
  celebrating: 'Lazy, slaví',
  sleeping: 'Lazy, spí',
};

function Eyes({ mood }: { mood: Mood }) {
  const stroke = { stroke: '#fff', strokeWidth: 2.5, strokeLinecap: 'round' as const, fill: 'none' };
  switch (mood) {
    case 'content':
    case 'celebrating':
      return (
        <g {...stroke}>
          <path d="M40 63 q5 -6 10 0" />
          <path d="M70 63 q5 -6 10 0" />
        </g>
      );
    case 'sleeping':
      return (
        <g {...stroke}>
          <path d="M40 61 q5 5 10 0" />
          <path d="M70 61 q5 5 10 0" />
        </g>
      );
    case 'teasing':
      return (
        <g>
          <circle cx="45" cy="62" r="3.2" fill="#fff" />
          <path d="M70 62 h10" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M69 50 q6 -4 12 0" stroke={DARK} strokeWidth="2.5" strokeLinecap="round" fill="none" />
        </g>
      );
    case 'calm':
      return (
        <g fill="#fff">
          <circle cx="45" cy="62" r="3" />
          <circle cx="75" cy="62" r="3" />
        </g>
      );
  }
}

function Mouth({ mood }: { mood: Mood }) {
  const line = { stroke: DARK, strokeWidth: 2.5, strokeLinecap: 'round' as const, fill: 'none' };
  switch (mood) {
    case 'content':
      return <path d="M52 81 q8 7 16 0" {...line} />;
    case 'celebrating':
      return <path d="M50 80 q10 12 20 0 z" fill={DARK} />;
    case 'teasing':
      return <path d="M54 82 q8 3 14 -3" {...line} />;
    case 'calm':
      return <path d="M54 82 q6 3 12 0" {...line} />;
    case 'sleeping':
      return <ellipse cx="60" cy="83" rx="3" ry="2.5" fill={DARK} />;
  }
}

function Confetti() {
  const bits: [number, number, string][] = [
    [14, 22, '#e07a5f'], [100, 16, '#81b29a'], [22, 96, '#f2cc8f'], [104, 92, '#3d85c6'],
    [8, 58, '#81b29a'], [112, 54, '#e07a5f'], [60, 8, '#f2cc8f'],
  ];
  return (
    <g>
      {bits.map(([x, y, c], i) => (
        <rect key={i} x={x} y={y} width="6" height="6" rx="1.5" fill={c} transform={`rotate(${i * 25} ${x + 3} ${y + 3})`} />
      ))}
    </g>
  );
}
