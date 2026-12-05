import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { confettiBurst } from '../../ui/celebrate';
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
import { HabitIcon, IconCheck, IconFlame, IconSnow, IconStar } from '../../ui/icons';
import { TextSheet } from '../../ui/Sheet';

function addDays(isoDate: string, delta: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function longDate(iso: string) {
  const s = new Date(`${iso}T12:00:00Z`).toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Čas uložených dat pro offline banner; starší než dnešek i s datem.
function offlineStamp(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' })} ${time}`;
}

// Splněné návyky (po doběhnutí oslavy) jdou na konec, jinak zůstává pořadí ze serveru.
// Když je hotové všechno, poslední odškrtnutý zůstane na svém místě (prev = dosavadní pořadí).
function sortSettled(list: TodayHabit[], date: string, justDone: Set<string>, prev: string[] | null) {
  const settled = (h: TodayHabit) => (h.logs[date]?.done ?? false) && !justDone.has(h.id);
  if (prev && list.length > 0 && list.every(settled)) {
    const byId = new Map(list.map((h) => [h.id, h]));
    if (prev.length === list.length && prev.every((id) => byId.has(id))) return prev.map((id) => byId.get(id)!);
  }
  return [...list.filter((h) => !settled(h)), ...list.filter(settled)];
}

// Sbalená karta výběru dalšího návyku (pamatuje se podle id výběru).
const CHOICE_COLLAPSED_KEY = 'rule.choiceCollapsed';

export function TodayScreen({ onOpenHabits }: { onOpenHabits: () => void }) {
  const [data, setData] = useState<Today | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const [tzMismatch, setTzMismatch] = useState<string | null>(null);
  const [offlineSince, setOfflineSince] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<TodayHabit | null>(null);
  // klepnutí na připomínku otevře aplikaci s ?habit=<id>
  const [focusId] = useState(() => new URLSearchParams(location.search).get('habit'));
  const [collapsedChoice, setCollapsedChoice] = useState(() => localStorage.getItem(CHOICE_COLLAPSED_KEY));
  const collapseChoice = (id: string, collapsed: boolean) => {
    if (collapsed) localStorage.setItem(CHOICE_COLLAPSED_KEY, id);
    else localStorage.removeItem(CHOICE_COLLAPSED_KEY);
    setCollapsedChoice(collapsed ? id : null);
    // rozbalená karta je zase nahoře, tak k ní dojedeme
    if (!collapsed) requestAnimationFrame(() => document.querySelector('.qcard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  // pořadí naposledy vykresleného seznamu (pro den a záložku Dnes/Včera)
  const shownOrder = useRef<{ date: string; ids: string[] } | null>(null);

  const load = useCallback(async () => {
    // nejdřív odeslat, co se zapsalo bez připojení
    const rejected = await flushQueue((l) => saveLog(l.habit_id, l.local_date, l.done, l.note, l.logged_at));
    try {
      const t = await getToday();
      setData(t);
      rememberToday(t);
      setOfflineSince(null);
      setIconBadge(t.habits.filter((h) => !h.logs[t.local_date]?.done).length);
      setError(rejected.length ? `Některá odškrtnutí zapsaná bez připojení se nepodařilo uložit: ${rejected[0]}` : null);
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

  // Oslava odškrtnutí: konfety, „pop“ kolečka a se zpožděním přesun dolů.
  const [justDone, setJustDone] = useState<Set<string>>(() => new Set());
  const [popId, setPopId] = useState<string | null>(null);
  const celebrate = (id: string) => {
    const btn = document.querySelector(`#habit-${id} .check`);
    if (btn) confettiBurst(btn);
    setPopId(id);
    setJustDone((s) => new Set(s).add(id));
    setTimeout(() => {
      setJustDone((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
      setPopId((p) => (p === id ? null : p));
    }, 850);
  };

  // Plynulé přeskládání seznamu (FLIP): po změně pořadí návyky dojedou na nové místo.
  const listRef = useRef<HTMLUListElement>(null);
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const next = new Map<string, number>();
    for (const li of Array.from(list.children) as HTMLElement[]) {
      const id = li.dataset.id!;
      next.set(id, li.offsetTop);
      const prev = tops.current.get(id);
      if (reduce || prev === undefined || Math.abs(prev - li.offsetTop) < 2) continue;
      li.style.transition = 'none';
      li.style.transform = `translateY(${prev - li.offsetTop}px)`;
      requestAnimationFrame(() => {
        li.style.transition = 'transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)';
        li.style.transform = '';
      });
    }
    tops.current = next;
  });

  // Lišta postupu při otevření naroste z nuly.
  const [barReady, setBarReady] = useState(false);
  useEffect(() => {
    if (!data || barReady) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setBarReady(true)));
    return () => cancelAnimationFrame(id);
  }, [data, barReady]);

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
  const { active_count, required_count } = data.today;
  // počet splněných počítáme i z okamžitého (optimistického) stavu, ať lišta naroste hned po klepnutí
  const done_count = Math.min(active_count, data.habits.filter((h) => h.counts_today && h.logs[data.local_date]?.done).length);
  const remaining = Math.max(0, required_count - done_count);
  // série zahrnuje i dnešek, jakmile je laťka splněná
  const streakNow = data.streak.current + (data.today.met ? 1 : 0);
  const longest = Math.max(data.streak.longest, streakNow);
  // sbalit jde jen už vybranou volbu; sbalená karta jede na konec stránky
  const choiceCollapsed = !!data.choice?.chosen && collapsedChoice === data.choice.id;
  const prevOrder = shownOrder.current?.date === date ? shownOrder.current.ids : null;
  const shownHabits = sortSettled(data.habits, date, justDone, prevOrder);
  shownOrder.current = { date, ids: shownHabits.map((h) => h.id) };

  async function save(h: TodayHabit, done: boolean, note: string | null) {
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

  function tap(h: TodayHabit) {
    const done = h.logs[date]?.done ?? false;
    if (h.type === 'check_note' && !done) setNoteFor(h);
    else {
      if (!done) celebrate(h.id);
      save(h, !done, h.logs[date]?.note ?? null);
    }
  }

  return (
    <main className="screen">
      <div className="today-top">
        <div>
          <div className="eyebrow">{longDate(data.local_date)}</div>
          <h1 className="title">Dnes</h1>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {data.level !== undefined && (
            <span className="chip c-lilac" aria-label={`Level ${data.level}`}>
              <IconStar size={14} stroke={2.6} /> Level {data.level}
            </span>
          )}
          <span className="chip c-sky" aria-label={`Zmrazení série v zásobě: ${data.streak.freezes}`}>
            <IconSnow size={14} stroke={2.6} /> {data.streak.freezes}
          </span>
        </div>
      </div>

      {data.lazy && (
        <section className="lazy-hero" aria-live="polite">
          <Lazy mood={data.lazy.mood} size={84} />
          <p>{data.lazy.text}</p>
        </section>
      )}

      {offlineSince && (
        <div className="banner sky" role="status">
          <span className="small" style={{ fontWeight: 700 }}>
            Jsi offline, data jsou z {offlineStamp(offlineSince)}. Odškrtnutí se
            uloží a odešlou, až budeš zase online.
          </span>
        </div>
      )}

      {data.check_in && <CheckInCard checkIn={data.check_in} hasChoice={!!data.choice?.chosen} onChanged={load} />}
      {data.choice && !choiceCollapsed && (
        <ChoiceCard choice={data.choice} onChanged={load} onCollapse={(c) => collapseChoice(data.choice!.id, c)} />
      )}

      <section className="card streak-card" aria-label="Série">
        <div className="row" style={{ gap: 12 }}>
          <span className="flame">
            <IconFlame size={24} />
          </span>
          <div style={{ flex: 1, display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span className="streak-num">{streakNow}</span>
            <span style={{ fontWeight: 800, fontSize: 15 }}>{days(streakNow).replace(/^\S+ /, '')} v řadě</span>
          </div>
          <div className="streak-best">
            Nejdelší
            <b>{days(longest)}</b>
          </div>
        </div>
        <StreakPath
          path={data.path ?? []}
          today={data.local_date}
          todayMet={data.today.met}
          streakNow={streakNow}
          badge={data.milestones?.badge}
          unlockOn={data.milestones?.unlock_on}
        />
      </section>

      {tzMismatch && (
        <div className="banner">
          <span className="small" style={{ fontWeight: 700 }}>Telefon je v jiném časovém pásmu ({tzMismatch}). Počítat dny podle něj?</span>
          <button
            className="btn small sun"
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

      <NotificationSetup compact />

      {active_count > 0 && (
        <div className="stack-tight">
          <div className="progress-row">
            <span>
              {done_count} z {active_count} hotovo · {remaining > 0 ? `do série chybí ${habitsWord(remaining)}` : 'den je splněný'}
            </span>
          </div>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={active_count} aria-valuenow={done_count}
            aria-label={`Splněno ${done_count} z ${active_count}, pro sérii stačí ${required_count}`}>
            <div className="progress-fill" style={{ width: barReady ? `${(done_count / active_count) * 100}%` : 0 }} />
            <div className="progress-mark" style={{ left: `${(required_count / active_count) * 100}%` }} />
          </div>
        </div>
      )}

      {canBackfill && (
        <div className="segmented" role="tablist" aria-label="Den">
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
          <p style={{ fontWeight: 700 }}>Zatím nemáš žádný návyk.</p>
          <button className="btn sun" onClick={onOpenHabits}>
            Přidat návyk
          </button>
        </div>
      ) : (
        <ul className="habit-list" ref={listRef}>
          {shownHabits.map((h) => {
            const entry = h.logs[date];
            const done = entry?.done ?? false;
            const settled = done && !justDone.has(h.id);
            const sub = [h.target_text, h.trigger_text].filter(Boolean).join(' · ');
            return (
              <li key={h.id} id={`habit-${h.id}`} data-id={h.id}
                className={`soft habit${done ? ' done' : ''}${settled ? ' settled' : ''}${h.id === focusId ? ' focused' : ''}`}>
                <HabitIcon name={h.name} />
                <div className="habit-body">
                  <div className="habit-name">{h.name}</div>
                  {sub && <div className="habit-sub">{sub}</div>}
                  {day === 'today' && !h.counts_today && <span className="chip sm c-sun tag">do série až od zítřka</span>}
                  {h.type === 'check_note' && done && entry?.note && (
                    <button className="note-preview" onClick={() => setNoteFor(h)} aria-label={`Upravit poznámku: ${entry.note}`}>
                      {entry.note}
                    </button>
                  )}
                </div>
                <button className={`check${done ? ' on' : ''}${popId === h.id ? ' pop' : ''}`} aria-pressed={done}
                  aria-label={`Hotovo: ${h.name}`} onClick={() => tap(h)}>
                  {done && <IconCheck size={22} />}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {data.choice && choiceCollapsed && (
        <ChoiceCard choice={data.choice} onChanged={load} collapsed onCollapse={(c) => collapseChoice(data.choice!.id, c)} />
      )}

      {noteFor && (
        <TextSheet
          title={noteFor.name}
          hint="Co to bylo? Poznámku najdeš ve statistikách."
          value={noteFor.logs[date]?.note ?? ''}
          placeholder="Krátká poznámka"
          maxLength={500}
          multiline
          onClose={() => setNoteFor(null)}
          onSave={(note) => {
            const h = noteFor;
            const wasDone = h.logs[date]?.done ?? false;
            setNoteFor(null);
            if (!wasDone) celebrate(h.id);
            save(h, true, note || null);
          }}
        />
      )}
    </main>
  );
}
