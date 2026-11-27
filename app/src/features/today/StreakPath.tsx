import type { DayStatus } from '../../lib/api';
import { days } from '../../lib/plural';
import { IconMedal, IconSnow, IconUnlock } from '../../ui/icons';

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
// s milníky: nejbližší odznak (fialová) a den odemčení dalšího návyku (žlutá).
export function StreakPath(props: {
  path: { date: string; status: DayStatus }[];
  today: string;
  todayMet: boolean;
  streakNow: number;
  badge?: { name: string; threshold: number } | null;
  unlockOn?: string | null;
}) {
  const badgeIn = props.badge ? props.badge.threshold - props.streakNow : null;
  const unlockIn = props.unlockOn ? diffDays(props.unlockOn, props.today) : null;
  const badgeDate = badgeIn !== null && badgeIn > 0 ? addDays(props.today, badgeIn) : null;

  const tiles: { date: string; kind: Kind }[] = [
    ...props.path.slice(-PAST).map((p) => ({ date: p.date, kind: p.status as Kind })),
    { date: props.today, kind: props.todayMet ? 'today-met' : 'today' },
    ...Array.from({ length: FUTURE }, (_, i) => ({ date: addDays(props.today, i + 1), kind: 'future' as Kind })),
  ];

  return (
    <>
      <ol className="path" aria-label="Cesta série">
        {tiles.map((t) => {
          const isUnlock = t.kind === 'future' && t.date === props.unlockOn;
          const isBadge = t.kind === 'future' && t.date === badgeDate;
          const marks = [isBadge ? `odznak ${props.badge!.name}` : null, isUnlock ? 'nový návyk' : null].filter(Boolean);
          const cls = isUnlock ? 'ms-unlock' : isBadge ? 'ms-badge' : t.kind;
          const label = `${dayLabel(t.date)}: ${[LABEL[t.kind], ...marks].join(', ')}`;
          return (
            <li key={t.date} className={`tile ${cls}`} title={label}>
              <span className="sr-only">{label}</span>
              {t.kind === 'frozen' && <IconSnow size={12} stroke={3} />}
              {isUnlock && <IconUnlock size={12} stroke={2.6} />}
              {isBadge && !isUnlock && <IconMedal size={12} stroke={2.6} />}
            </li>
          );
        })}
      </ol>
      {((badgeIn !== null && badgeIn > 0) || (unlockIn !== null && unlockIn >= 0)) && (
        <div className="milestones">
          {badgeIn !== null && badgeIn > 0 && (
            <span className="chip sm c-lilac">
              {props.badge!.name} za {days(badgeIn)}
            </span>
          )}
          {unlockIn !== null && unlockIn >= 0 && (
            <span className="chip sm c-sun">Nový návyk {unlockIn === 0 ? 'dnes' : `za ${days(unlockIn)}`}</span>
          )}
        </div>
      )}
    </>
  );
}
