import type { DayStatus } from '../../lib/api';
import { days } from '../../lib/plural';

type Kind = DayStatus | 'today' | 'today-met' | 'future';

const LABEL: Record<Kind, string> = {
  done: 'splněno',
  frozen: 'zmrazeno',
  missed: 'nesplněno',
  skipped: 'bez návyků',
  today: 'dnes, zatím nesplněno',
  'today-met': 'dnes, splněno',
  future: 'zatím před tebou',
};

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function dayLabel(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
}
const diffDays = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);

const PAST = 10;
const FUTURE = 4;

// Cesta série: uzavřené dny, dnešek (prázdný, dokud není splněná laťka) a dny před tebou
// s milníky: nejbližší odznak a den odemčení dalšího návyku.
export function StreakPath(props: {
  path: { date: string; status: DayStatus }[];
  today: string;
  todayMet: boolean;
  streakNow: number;
  badge?: { name: string; threshold: number } | null;
  unlockOn?: string | null;
}) {
  const badgeIn = props.badge ? props.badge.threshold - props.streakNow : null; // za kolik dní (při plnění)
  const unlockIn = props.unlockOn ? diffDays(props.unlockOn, props.today) : null;
  const badgeDate = badgeIn !== null && badgeIn > 0 ? addDays(props.today, badgeIn) : null;

  const tiles: { date: string; kind: Kind }[] = [
    ...props.path.slice(-PAST).map((p) => ({ date: p.date, kind: p.status as Kind })),
    { date: props.today, kind: props.todayMet ? 'today-met' : 'today' },
    ...Array.from({ length: FUTURE }, (_, i) => ({ date: addDays(props.today, i + 1), kind: 'future' as Kind })),
  ];

  const marks = (date: string) =>
    [date === badgeDate ? `odznak ${props.badge!.name}` : null, date === props.unlockOn ? 'nový návyk' : null].filter(Boolean);

  return (
    <div>
      <ol className="path" aria-label="Cesta série">
        {tiles.map((t) => {
          const m = marks(t.date);
          const icon =
            t.kind === 'frozen' ? '❄' : t.kind === 'done' || t.kind === 'today-met' ? '✓' : t.date === props.unlockOn ? '🔓' : t.date === badgeDate ? '🏅' : '';
          return (
            <li key={t.date} className={`tile ${t.kind}${m.length ? ' milestone' : ''}`} title={`${dayLabel(t.date)}: ${[LABEL[t.kind], ...m].join(', ')}`}>
              <span className="sr-only">
                {dayLabel(t.date)}: {[LABEL[t.kind], ...m].join(', ')}
              </span>
              <span aria-hidden>{icon}</span>
            </li>
          );
        })}
      </ol>
      {(badgeIn !== null || (unlockIn !== null && unlockIn >= 0)) && (
        <p className="milestones small muted">
          {badgeIn !== null && badgeIn > 0 && (
            <span>
              🏅 {props.badge!.name} za {days(badgeIn)}
            </span>
          )}
          {unlockIn !== null && unlockIn >= 0 && <span>🔓 Nový návyk {unlockIn === 0 ? 'dnes' : `za ${days(unlockIn)}`}</span>}
        </p>
      )}
    </div>
  );
}
