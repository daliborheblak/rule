import { useEffect, useMemo, useState } from 'react';
import { getStats, type DayStatus, type Stats } from '../../lib/api';
import { days } from '../../lib/plural';

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'numeric' }) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('cs-CZ', { ...opts, timeZone: 'UTC' });

export function StatsScreen() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [habitFilter, setHabitFilter] = useState('');

  useEffect(() => {
    getStats().then(setStats).catch((e) => setError(e.message));
  }, []);

  if (!stats) return <main className="screen">{error ? <p className="error">{error}</p> : <p className="muted">Načítám…</p>}</main>;

  const notes = habitFilter ? stats.notes.filter((n) => n.habit_id === habitFilter) : stats.notes;
  const notedHabits = [...new Map(stats.notes.map((n) => [n.habit_id, n.habit])).entries()];

  return (
    <main className="screen stack">
      <h2>Statistiky</h2>

      <section className="stack-tight full">
        <h3>Level {stats.level} a odznaky</h3>
        <p className="small muted">Level = 1 + počet stabilních a zvládnutých návyků.</p>
        <ul className="badges">
          {stats.badges.map((b) => (
            <li key={`${b.code}-${b.name}`} className={b.earned_on ? 'badge earned' : 'badge'}>
              <span className="badge-icon" aria-hidden>
                {b.earned_on ? '🏅' : '○'}
              </span>
              <span>
                <span className="badge-name">{b.name}</span>
                <span className="small muted block">
                  {b.earned_on ? `získáno ${fmt(b.earned_on)}` : b.threshold ? `série ${days(b.threshold)}` : ''}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="stack-tight full">
        <h3>Kalendář</h3>
        <Calendar calendar={stats.calendar} today={stats.local_date} />
      </section>

      <section className="stack-tight full">
        <h3>Úspěšnost po týdnech</h3>
        <p className="small muted">Podíl splněných dní v týdnu, kdy byl návyk aktivní. Čára ukazuje 80 %, hranici pro další návyk.</p>
        {stats.habits.length === 0 && <p className="muted small">Zatím žádné návyky.</p>}
        {stats.habits.map((h) => (
          <WeeklyBars key={h.id} name={h.name} weeks={h.weeks} />
        ))}
      </section>

      <section className="stack-tight full">
        <h3>Poznámky</h3>
        {notedHabits.length > 1 && (
          <label className="full">
            Návyk
            <select value={habitFilter} onChange={(e) => setHabitFilter(e.target.value)}>
              <option value="">Všechny</option>
              {notedHabits.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {notes.length === 0 && <p className="muted small">Zatím žádné poznámky.</p>}
        <ul className="plain-list notes">
          {notes.map((n) => (
            <li key={`${n.habit_id}-${n.date}`} className="card">
              <span className="small muted">
                {fmt(n.date, { day: 'numeric', month: 'long', year: 'numeric' })} · {n.habit}
              </span>
              <p className="note-text">{n.note}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

const STATUS_LABEL: Record<DayStatus, string> = { done: 'splněno', frozen: 'zmrazeno', missed: 'nesplněno', skipped: 'bez návyků' };

// Kalendář: týdny pod sebou (po–ne), barva = stav dne. Legenda je vždy vidět, ne jen barva.
function Calendar({ calendar, today }: { calendar: Stats['calendar']; today: string }) {
  const byDate = useMemo(() => new Map(calendar.map((c) => [c.date, c])), [calendar]);
  const weeks = useMemo(() => {
    if (calendar.length === 0) return [];
    const first = new Date(`${calendar[0].date}T12:00:00Z`);
    first.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7)); // pondělí
    const end = Date.parse(`${today}T12:00:00Z`);
    const rows: string[][] = [];
    for (let d = new Date(first); d.getTime() <= end; ) {
      const row: string[] = [];
      for (let i = 0; i < 7; i++) {
        row.push(d.toISOString().slice(0, 10));
        d.setUTCDate(d.getUTCDate() + 1);
      }
      rows.push(row);
    }
    return rows;
  }, [calendar, today]);

  if (weeks.length === 0) return <p className="muted small">Kalendář se naplní po první uzavřené noci.</p>;
  return (
    <>
      <div className="cal" role="table" aria-label="Kalendář plnění">
        <div className="cal-row cal-head" role="row">
          {['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'].map((d) => (
            <span key={d} role="columnheader">
              {d}
            </span>
          ))}
        </div>
        {weeks.map((row) => (
          <div key={row[0]} className="cal-row" role="row">
            {row.map((date) => {
              const c = byDate.get(date);
              const label = c ? `${fmt(date)}: ${STATUS_LABEL[c.status]}, ${c.done} z ${c.active}` : `${fmt(date)}: bez záznamu`;
              return (
                <span key={date} role="cell" className={`cal-cell ${c?.status ?? 'none'}${date === today ? ' today' : ''}`} title={label} aria-label={label}>
                  {Number(date.slice(8))}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className="legend small">
        <span><i className="cal-cell done" /> splněno</span>
        <span><i className="cal-cell frozen" /> zmrazeno</span>
        <span><i className="cal-cell missed" /> nesplněno</span>
      </p>
    </>
  );
}

// Týdenní sloupce jednoho návyku: jedna řada, jedna barva; detail po klepnutí, tabulka pro čtečky.
function WeeklyBars({ name, weeks }: { name: string; weeks: { week: string; active: number; done: number }[] }) {
  const [sel, setSel] = useState<number | null>(null);
  const H = 96;
  const pct = (w: { active: number; done: number }) => (w.active ? Math.round((w.done / w.active) * 100) : null);
  const describe = (w: { week: string; active: number; done: number }) =>
    w.active ? `týden od ${fmt(w.week)}: ${w.done} z ${w.active} dní (${pct(w)} %)` : `týden od ${fmt(w.week)}: návyk nebyl aktivní`;
  const lastActive = [...weeks].reverse().find((w) => w.active);
  const shown = sel !== null ? weeks[sel] : lastActive;

  return (
    <figure className="bars-figure card">
      <figcaption className="habit-name">{name}</figcaption>
      <p className="small bars-detail" aria-live="polite">
        {shown ? describe(shown) : 'Zatím bez uzavřených dní'}
      </p>
      <div className="bars" style={{ height: H }} onMouseLeave={() => setSel(null)}>
        <div className="bars-ref" style={{ bottom: H * 0.8 }} aria-hidden>
          <span>80 %</span>
        </div>
        {weeks.map((w, i) => {
          const p = pct(w);
          return (
            <button
              key={w.week}
              className={`bar-hit${sel === i ? ' selected' : ''}`}
              aria-label={describe(w)}
              onMouseEnter={() => setSel(i)}
              onFocus={() => setSel(i)}
              onClick={() => setSel(i)}
            >
              {p !== null && <span className="bar" style={{ height: Math.max(2, (H * p) / 100) }} />}
            </button>
          );
        })}
      </div>
      <div className="bars-axis small muted" aria-hidden>
        <span>{fmt(weeks[0].week)}</span>
        <span>tento týden</span>
      </div>
      <details className="research">
        <summary>Tabulka</summary>
        <table className="small">
          <thead>
            <tr>
              <th>Týden od</th>
              <th>Splněno</th>
              <th>Úspěšnost</th>
            </tr>
          </thead>
          <tbody>
            {weeks.filter((w) => w.active).map((w) => (
              <tr key={w.week}>
                <td>{fmt(w.week)}</td>
                <td>
                  {w.done} z {w.active}
                </td>
                <td>{pct(w)} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
