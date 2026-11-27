import { useCallback, useEffect, useState } from 'react';
import { getProfile, getToday, saveLog, updateProfile, type Today, type TodayHabit } from '../../lib/api';
import { days, habits as habitsWord } from '../../lib/plural';
import { setIconBadge } from '../../lib/push';
import { applyQueued, enqueue, flushQueue, isNetworkError, lastToday, queued, rememberToday } from '../../lib/offline';
import { Lazy } from '../lazy/Lazy';
import { NotificationSetup } from '../notifications/NotificationSetup';
import { StreakPath } from './StreakPath';
import { Onboarding } from '../onboarding/Onboarding';
import { CheckInCard } from '../progress/CheckInCard';
import { ChoiceCard } from '../progress/ChoiceCard';

function addDays(isoDate: string, delta: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function TodayScreen({ onOpenHabits }: { onOpenHabits: () => void }) {
  const [data, setData] = useState<Today | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const [tzMismatch, setTzMismatch] = useState<string | null>(null);
  const [offlineSince, setOfflineSince] = useState<string | null>(null);
  // klepnutí na připomínku otevře aplikaci s ?habit=<id>
  const [focusId] = useState(() => new URLSearchParams(location.search).get('habit'));

  const load = useCallback(async () => {
    // nejdřív odeslat, co se zapsalo bez připojení
    const rejected = await flushQueue((l) => saveLog(l.habit_id, l.local_date, l.done, l.note, l.logged_at));
    try {
      const t = await getToday();
      setData(t);
      rememberToday(t);
      setOfflineSince(null);
      setIconBadge(t.habits.filter((h) => !h.logs[t.local_date]?.done).length);
      setError(rejected.length ? `Některá offline odškrtnutí server nepřijal: ${rejected[0]}` : null);
    } catch (e) {
      const cached = isNetworkError(e) ? lastToday() : null;
      if (cached) {
        setData(applyQueued(cached.data, await queued().catch(() => [])));
        setOfflineSince(cached.at);
        setError(null);
      } else {
        setError((e as Error).message);
      }
    }
  }, []);

  useEffect(() => {
    load();
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', load);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', load);
    };
  }, [load]);

  useEffect(() => {
    if (!focusId || !data) return;
    document.getElementById(`habit-${focusId}`)?.scrollIntoView({ block: 'center' });
    history.replaceState(null, '', location.pathname);
  }, [focusId, data]);

  // Časové pásmo se samo nemění; při rozdílu nabídneme přepnutí.
  useEffect(() => {
    const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    getProfile()
      .then((p) => setTzMismatch(p.timezone !== deviceTz ? deviceTz : null))
      .catch(() => undefined);
  }, []);

  if (!data) {
    return <main className="screen">{error ? <p className="error">{error}</p> : <p className="muted">Načítám…</p>}</main>;
  }

  if (data.onboarding_needed) return <Onboarding onDone={load} />;

  const canBackfill = data.editable_from < data.local_date;
  const date = day === 'today' ? data.local_date : addDays(data.local_date, -1);
  const { active_count, done_count, required_count } = data.today;
  const remaining = Math.max(0, required_count - done_count);
  // série zahrnuje i dnešek, jakmile je laťka splněná
  const streakNow = data.streak.current + (data.today.met ? 1 : 0);

  async function toggle(h: TodayHabit, done: boolean, note: string | null) {
    // okamžitá odezva, pravdu pak vrátí server
    setData((prev) =>
      prev && {
        ...prev,
        habits: prev.habits.map((x) => (x.id === h.id ? { ...x, logs: { ...x.logs, [date]: { done, note } } } : x)),
      },
    );
    const loggedAt = new Date().toISOString();
    try {
      await saveLog(h.id, date, done, note, loggedAt);
    } catch (e) {
      if (isNetworkError(e)) {
        // bez připojení: uložit do fronty, odešle se při dalším otevření
        await enqueue({ habit_id: h.id, local_date: date, done, note, logged_at: loggedAt });
        setOfflineSince((s) => s ?? new Date().toISOString());
        return;
      }
      setError((e as Error).message);
    }
    load();
  }

  return (
    <main className="screen">
      {data.lazy && (
        <section className="lazy" aria-live="polite">
          <Lazy mood={data.lazy.mood} size={84} />
          <p className="bubble">{data.lazy.text}</p>
        </section>
      )}

      <header className="today-head">
        <div className="streak">
          <span className="streak-number">{streakNow}</span>
          <span className="streak-label">{days(streakNow).replace(/^\S+ /, '')} v řadě</span>
        </div>
        <p className="muted small">
          Nejdelší série: {days(Math.max(data.streak.longest, streakNow))} ·{' '}
          <span title="Zmrazení série">❄ {data.streak.freezes}</span>
          {data.level !== undefined && <> · <span className="level-chip">Level {data.level}</span></>}
        </p>
        <StreakPath
          path={data.path ?? []}
          today={data.local_date}
          todayMet={data.today.met}
          streakNow={streakNow}
          badge={data.milestones?.badge}
          unlockOn={data.milestones?.unlock_on}
        />
        {active_count > 0 && (
          <p className="progress">
            Dnes {done_count} z {active_count}
            {remaining > 0 ? ` · pro sérii ještě ${habitsWord(remaining)}` : ' · den je splněný'}
          </p>
        )}
      </header>

      {tzMismatch && (
        <div className="banner">
          <span>Telefon je v pásmu {tzMismatch}. Přepnout?</span>
          <button
            className="small-btn"
            onClick={async () => {
              await updateProfile({ timezone: tzMismatch });
              setTzMismatch(null);
              load();
            }}
          >
            Přepnout
          </button>
        </div>
      )}

      {offlineSince && (
        <div className="banner offline-banner" role="status">
          <span className="small">
            Jsi offline, data jsou z {new Date(offlineSince).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })}.
            Odškrtnutí se uloží a odešlou, až bude připojení.
          </span>
        </div>
      )}

      <NotificationSetup compact />

      {data.check_in && <CheckInCard checkIn={data.check_in} hasChoice={!!data.choice?.chosen} onChanged={load} />}
      {data.choice && <ChoiceCard choice={data.choice} onChanged={load} />}

      {canBackfill && (
        <div className="segmented" role="tablist">
          <button role="tab" aria-selected={day === 'today'} className={day === 'today' ? 'active' : ''} onClick={() => setDay('today')}>
            Dnes
          </button>
          <button role="tab" aria-selected={day === 'yesterday'} className={day === 'yesterday' ? 'active' : ''} onClick={() => setDay('yesterday')}>
            Včera
          </button>
        </div>
      )}

      {error && <p className="error">{error}</p>}

      {data.habits.length === 0 ? (
        <div className="empty">
          <p>Zatím nemáš žádný návyk.</p>
          <button className="primary" onClick={onOpenHabits}>
            Přidat návyk
          </button>
        </div>
      ) : (
        <ul className="habit-list">
          {data.habits.map((h) => (
            <HabitRow key={h.id} focused={h.id === focusId} habit={h} entry={h.logs[date]} showStartsTomorrow={day === 'today' && !h.counts_today} onSave={toggle} />
          ))}
        </ul>
      )}
    </main>
  );
}

function HabitRow(props: {
  focused: boolean;
  habit: TodayHabit;
  entry: { done: boolean; note: string | null } | undefined;
  showStartsTomorrow: boolean;
  onSave: (h: TodayHabit, done: boolean, note: string | null) => void;
}) {
  const { habit, entry } = props;
  const done = entry?.done ?? false;
  const withNote = habit.type === 'check_note';
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(entry?.note ?? '');

  useEffect(() => setNote(entry?.note ?? ''), [entry?.note]);

  function onTap() {
    if (withNote && !done) setEditing(true);
    else props.onSave(habit, !done, entry?.note ?? null);
  }

  return (
    <li id={`habit-${habit.id}`} className={`habit${done ? ' done' : ''}${props.focused ? ' focused' : ''}`}>
      <button className="check" aria-pressed={done} aria-label={done ? `Vrátit: ${habit.name}` : `Hotovo: ${habit.name}`} onClick={onTap}>
        {done ? '✓' : ''}
      </button>
      <div className="habit-body">
        <div className="habit-name">{habit.name}</div>
        {(habit.target_text || habit.trigger_text) && (
          <div className="muted small">{[habit.target_text, habit.trigger_text].filter(Boolean).join(' · ')}</div>
        )}
        {props.showStartsTomorrow && <div className="tag">do série se počítá od zítřka</div>}
        {withNote && done && !editing && entry?.note && (
          <button className="note-preview" onClick={() => setEditing(true)}>
            {entry.note}
          </button>
        )}
        {editing && (
          <form
            className="note-form"
            onSubmit={(e) => {
              e.preventDefault();
              setEditing(false);
              props.onSave(habit, true, note.trim() || null);
            }}
          >
            <textarea autoFocus maxLength={500} rows={2} placeholder="Co to bylo?" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="row">
              <button className="primary small-btn">Hotovo</button>
              <button type="button" className="link" onClick={() => setEditing(false)}>
                Zrušit
              </button>
            </div>
          </form>
        )}
      </div>
    </li>
  );
}
