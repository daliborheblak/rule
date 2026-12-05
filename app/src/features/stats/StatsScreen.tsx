import { useEffect, useMemo, useState } from 'react';
import { getStats, type DayStatus, type Stats } from '../../lib/api';
import { IconChevron, IconMedal } from '../../ui/icons';
import { OptionSheet, ValueRow } from '../../ui/Sheet';

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'numeric' }) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('cs-CZ', { ...opts, timeZone: 'UTC' });

export function StatsScreen() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [habitFilter, setHabitFilter] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [allBadges, setAllBadges] = useState(false);

  useEffect(() => {
    getStats().then(setStats).catch((e) => setError(e.message));
  }, []);

  if (!stats) return <main className="screen">{error ? <p className="error">{error}</p> : <p className="muted">Načítám…</p>}</main>;

  const notes = habitFilter ? stats.notes.filter((n) => n.habit_id === habitFilter) : stats.notes;
  const notedHabits = [...new Map(stats.notes.map((n) => [n.habit_id, n.habit])).entries()];
  const stableCount = stats.level - 1;
  const badges = allBadges ? stats.badges : stats.badges.slice(0, 4);

  return (
    <main className="screen">
      <h1 className="title">Statistiky</h1>

      <section className="card level-card" aria-label="Level a odznaky">
        <div className="row space">
          <div>
            <div className="h" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>Level {stats.level}</div>
            <div className="level-sub">
              {stableCount === 0 ? 'Level roste s každým stabilním návykem' : `${stableCount} ${stableCount === 1 ? 'stabilní návyk' : stableCount < 5 ? 'stabilní návyky' : 'stabilních návyků'}`}
            </div>
          </div>
          {stats.badges.length > 4 && (
            <button className="link" style={{ color: 'var(--lilac-deep)' }} onClick={() => setAllBadges(!allBadges)}>
              {allBadges ? 'Méně' : 'Všechny odznaky'} <IconChevron size={16} />
            </button>
          )}
        </div>
        <ul className="badges" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {badges.map((b) => (
            <li key={`${b.code}-${b.name}`} className="badge">
              {b.earned_on ? (
                <span className="medal on"><IconMedal size={28} /></span>
              ) : (
                <span className="medal off">{b.threshold}</span>
              )}
              <span>{b.name}</span>
              {b.earned_on && (
                <span style={{ fontSize: 13, fontWeight: 700 }}>{fmt(b.earned_on)}</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="card pad stack-tight" aria-label="Kalendář">
        <h2 style={{ fontSize: 20 }}>Kalendář</h2>
        <Calendar calendar={stats.calendar} today={stats.local_date} />
      </section>

      <section className="stack-tight">
        <h2 style={{ fontSize: 22 }}>Úspěšnost po týdnech</h2>
        <p className="small muted" style={{ fontWeight: 600 }}>Podíl splněných dní v týdnu. Čára na 80 % je hranice pro další návyk.</p>
        {stats.habits.length === 0 && <p className="muted small">Zatím žádné návyky.</p>}
        <div className="stack" style={{ gap: 12, marginTop: 4 }}>
          {stats.habits.map((h) => (
            <WeeklyBars key={h.id} name={h.name} weeks={h.weeks} />
          ))}
        </div>
      </section>

      <section className="stack-tight">
        <h2 style={{ fontSize: 22 }}>Poznámky</h2>
        {notedHabits.length > 1 && (
          <div className="card rows">
            <ValueRow label="Návyk" value={habitFilter ? notedHabits.find(([id]) => id === habitFilter)?.[1] : 'Všechny'}
              onClick={() => setFilterOpen(true)} />
          </div>
        )}
        {notes.length === 0 && <p className="muted small" style={{ fontWeight: 600 }}>Zatím žádné poznámky.</p>}
        <ul className="stack-tight" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 10 }}>
          {notes.map((n) => (
            <li key={`${n.habit_id}-${n.date}`} className="card note-item">
              <span className="small muted" style={{ fontWeight: 700 }}>
                {fmt(n.date, { day: 'numeric', month: 'long' })} · {n.habit}
              </span>
              <p className="note-text">{n.note}</p>
            </li>
          ))}
        </ul>
      </section>

      {filterOpen && (
        <OptionSheet title="Poznámky k návyku" value={habitFilter}
          options={[{ value: '', label: 'Všechny' }, ...notedHabits.map(([id, name]) => ({ value: id, label: name }))]}
          onClose={() => setFilterOpen(false)} onPick={(v) => { setHabitFilter(v); setFilterOpen(false); }} />
      )}
    </main>
  );
}

const STATUS_LABEL: Record<DayStatus, string> = { done: 'splněno', frozen: 'zmrazeno', missed: 'nesplněno', skipped: 'bez návyků' };

// Kalendář: týdny pod sebou (po–ne), barva = stav dne, legenda je vždy vidět.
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

  if (weeks.length === 0) return <p className="muted small" style={{ fontWeight: 600 }}>Kalendář se začne plnit, jakmile se uzavře první den.</p>;
  return (
    <>
      <div className="cal" role="table" aria-label="Kalendář plnění">
        {['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'].map((d) => (
          <span key={d} className="cal-head" role="columnheader">{d}</span>
        ))}
        {weeks.flat().map((date) => {
          const c = byDate.get(date);
          const label = c ? `${fmt(date)}: ${STATUS_LABEL[c.status]}, ${c.done} z ${c.active}` : `${fmt(date)}: bez záznamu`;
          const cls = date === today ? 'today' : c && c.status !== 'skipped' ? c.status : '';
          return (
            <span key={date} role="cell" className={`cal-cell ${cls}`} title={label} aria-label={label}>
              {Number(date.slice(8))}
            </span>
          );
        })}
      </div>
      <p className="legend">
        <span><i style={{ background: 'var(--leaf-soft)' }} /> splněno</span>
        <span><i style={{ background: 'var(--sky-chip)' }} /> zmrazeno</span>
        <span><i style={{ border: '1.5px solid var(--dash)' }} /> nesplněno</span>
      </p>
    </>
  );
}

// Týdenní sloupce jednoho návyku: jedna řada, jedna barva; detail po klepnutí, tabulka pro čtečky.
function WeeklyBars({ name, weeks }: { name: string; weeks: { week: string; active: number; done: number }[] }) {
  const [sel, setSel] = useState<number | null>(null);
  const H = 100;
  const pct = (w: { active: number; done: number }) => (w.active ? Math.round((w.done / w.active) * 100) : null);
  const describe = (w: { week: string; active: number; done: number }) =>
    w.active ? `Týden od ${fmt(w.week)}: ${w.done} z ${w.active} ${w.active === 1 ? 'dne' : 'dní'} (${pct(w)} %)` : `Týden od ${fmt(w.week)}: návyk nebyl aktivní`;
  const lastActive = [...weeks].reverse().find((w) => w.active);
  const shown = sel !== null ? weeks[sel] : lastActive;

  return (
    <figure className="card pad bars-figure">
      <figcaption className="row space">
        <span className="h" style={{ fontSize: 20, fontWeight: 800 }}>{name}</span>
        {lastActive && <span className={`chip sm ${pct(lastActive)! >= 80 ? 'c-leaf' : 'c-sun'}`}>{pct(lastActive)} % naposledy</span>}
      </figcaption>
      <p className="bars-detail" aria-live="polite">{shown ? describe(shown) : 'Zatím bez uzavřených dní'}</p>
      <div className="bars" onMouseLeave={() => setSel(null)}>
        <div className="bars-ref" style={{ bottom: H * 0.8 }} aria-hidden="true">
          <span>80 %</span>
        </div>
        {weeks.map((w, i) => {
          const p = pct(w);
          return (
            <button key={w.week} className={`bar-hit${sel === i ? ' selected' : ''}`} aria-label={describe(w)}
              onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)} onClick={() => setSel(i)}>
              {p !== null && <span className={p >= 80 ? 'bar ok' : 'bar'} style={{ height: Math.max(3, (H * p) / 100) }} />}
            </button>
          );
        })}
      </div>
      <div className="bars-axis">
        <span aria-hidden="true">{fmt(weeks[0].week)}</span>
        <span className="legend" style={{ fontSize: 12, gap: 10 }}>
          <span><i style={{ background: 'var(--sun)' }} /> pod 80 %</span>
          <span><i style={{ background: 'var(--leaf)' }} /> od 80 %</span>
        </span>
        <span aria-hidden="true">tento týden</span>
      </div>
      <details className="research" style={{ padding: 0 }}>
        <summary>Zobrazit jako tabulku</summary>
        <table className="table">
          <thead>
            <tr><th>Týden od</th><th>Splněno</th><th>Úspěšnost</th></tr>
          </thead>
          <tbody>
            {weeks.filter((w) => w.active).map((w) => (
              <tr key={w.week}><td>{fmt(w.week)}</td><td>{w.done} z {w.active}</td><td>{pct(w)} %</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
