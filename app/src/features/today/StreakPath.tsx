import type { DayStatus } from '../../lib/api';

const LABEL: Record<DayStatus | 'today' | 'today-met', string> = {
  done: 'splněno',
  frozen: 'zmrazeno',
  missed: 'nesplněno',
  skipped: 'bez návyků',
  today: 'dnes, zatím nesplněno',
  'today-met': 'dnes, splněno',
};

function dayLabel(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
}

// Cesta série: každý den jedno políčko, dnešní zůstává prázdné, dokud není splněná laťka.
export function StreakPath(props: { path: { date: string; status: DayStatus }[]; today: string; todayMet: boolean }) {
  const tiles = [
    ...props.path.map((p) => ({ date: p.date, kind: p.status as keyof typeof LABEL })),
    { date: props.today, kind: (props.todayMet ? 'today-met' : 'today') as keyof typeof LABEL },
  ];
  return (
    <ol className="path" aria-label="Cesta série za posledních 14 dní">
      {tiles.map((t) => (
        <li key={t.date} className={`tile ${t.kind}`} title={`${dayLabel(t.date)}: ${LABEL[t.kind]}`}>
          <span className="sr-only">
            {dayLabel(t.date)}: {LABEL[t.kind]}
          </span>
          <span aria-hidden>{t.kind === 'frozen' ? '❄' : t.kind === 'done' || t.kind === 'today-met' ? '✓' : ''}</span>
        </li>
      ))}
    </ol>
  );
}
