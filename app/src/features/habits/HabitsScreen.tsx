import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  addIdea,
  createHabit,
  deleteIdea,
  getHabitStats,
  listHabits,
  listIdeas,
  shrinkHabit,
  updateHabit,
  type Habit,
  type HabitIdea,
  type HabitInput,
  type HabitStat,
  type HabitState,
  type HabitType,
} from '../../lib/api';
import { days } from '../../lib/plural';

const TYPE_LABEL: Record<HabitType, string> = {
  check: 'Odškrtnutí',
  check_note: 'Odškrtnutí s poznámkou',
  quantity: 'Množství',
};

const STATE_LABEL: Record<HabitState, string> = {
  planned: 'Naplánovaný',
  learning: 'V učení',
  stable: 'Stabilní',
  mastered: 'Zvládnutý',
  paused: 'Pozastavený',
  archived: 'Ukončený',
};

const ACTIVE: HabitState[] = ['learning', 'stable', 'mastered'];

function successText(s: HabitStat | undefined) {
  if (!s || s.active_days === 0) return null;
  return `${Math.round((s.done_days / s.active_days) * 100)} %`;
}

export function HabitsScreen() {
  const [items, setItems] = useState<Habit[] | null>(null);
  const [stats, setStats] = useState<Record<string, HabitStat>>({});
  const [ideas, setIdeas] = useState<HabitIdea[]>([]);
  const [editing, setEditing] = useState<Habit | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [h, s, i] = await Promise.all([listHabits(), getHabitStats(), listIdeas()]);
      setItems(h);
      setStats(Object.fromEntries(s.map((x) => [x.habit_id, x])));
      setIdeas(i);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function run(fn: () => Promise<void>, close = true) {
    try {
      await fn();
      if (close) setEditing(null);
      setError(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (editing) {
    return (
      <main className="screen">
        <HabitForm
          habit={editing === 'new' ? null : editing}
          stat={editing === 'new' ? undefined : stats[editing.id]}
          nextPriority={(items?.reduce((m, h) => Math.max(m, h.priority), 0) ?? 0) + 1}
          onCancel={() => setEditing(null)}
          onSubmit={(input) => run(() => (editing === 'new' ? createHabit(input) : updateHabit(editing.id, input)))}
          onState={(state) => editing !== 'new' && run(() => updateHabit(editing.id, { state }))}
          onShrink={(text) => editing !== 'new' && run(() => shrinkHabit(editing.id, text))}
        />
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  const active = items?.filter((h) => ACTIVE.includes(h.state)) ?? [];
  const other = items?.filter((h) => !ACTIVE.includes(h.state)) ?? [];

  return (
    <main className="screen">
      <div className="row space">
        <h2>Návyky</h2>
        <button className="primary small-btn" onClick={() => setEditing('new')}>
          Nový návyk
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {!items && <p className="muted">Načítám…</p>}
      <HabitList items={active} stats={stats} onOpen={setEditing} />
      {other.length > 0 && (
        <>
          <h3 className="muted">Pozastavené a ukončené</h3>
          <HabitList items={other} stats={stats} onOpen={setEditing} />
        </>
      )}

      <h3>Zásobník nápadů</h3>
      <p className="muted small">Návyky, ke kterým se chceš dostat. Lazy ti je nabídne, až přijde čas na další.</p>
      <ul className="plain-list">
        {ideas.map((i) => (
          <li key={i.id} className="list-item static">
            <span>
              {i.name}
              {i.target_text && <span className="muted small block">{i.target_text}</span>}
            </span>
            <button className="link small" onClick={() => confirm(`Smazat nápad „${i.name}“?`) && run(() => deleteIdea(i.id), false)}>
              Smazat
            </button>
          </li>
        ))}
      </ul>
      <IdeaForm onAdd={(idea) => run(() => addIdea(idea), false)} />
    </main>
  );
}

function HabitList({ items, stats, onOpen }: { items: Habit[]; stats: Record<string, HabitStat>; onOpen: (h: Habit) => void }) {
  return (
    <ul className="plain-list">
      {items.map((h) => {
        const success = successText(stats[h.id]);
        return (
          <li key={h.id}>
            <button className="list-item" onClick={() => onOpen(h)}>
              <span>
                {h.name}
                {h.target_text && <span className="muted small block">{h.target_text}</span>}
              </span>
              <span className="muted small right">
                {STATE_LABEL[h.state]}
                {success && <span className="block">{success}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function IdeaForm({ onAdd }: { onAdd: (i: Omit<HabitIdea, 'id'>) => void }) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  return (
    <form
      className="row wrap idea-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onAdd({ name: name.trim(), type: 'check', target_text: target.trim() || null, trigger_text: null });
        setName('');
        setTarget('');
      }}
    >
      <input maxLength={80} placeholder="Nový nápad" value={name} onChange={(e) => setName(e.target.value)} />
      <input maxLength={160} placeholder="Cíl (volitelné)" value={target} onChange={(e) => setTarget(e.target.value)} />
      <button className="small-btn" disabled={!name.trim()}>
        Přidat
      </button>
    </form>
  );
}

function HabitForm(props: {
  habit: Habit | null;
  stat: HabitStat | undefined;
  nextPriority: number;
  onCancel: () => void;
  onSubmit: (input: HabitInput) => void;
  onState: (s: HabitState) => void;
  onShrink: (text: string) => void;
}) {
  const h = props.habit;
  const [name, setName] = useState(h?.name ?? '');
  const [type, setType] = useState<HabitType>(h?.type ?? 'check');
  const [target, setTarget] = useState(h?.target_text ?? '');
  const [trigger, setTrigger] = useState(h?.trigger_text ?? '');
  const [reminder, setReminder] = useState(h?.reminder_time?.slice(0, 5) ?? '');
  const [shrinking, setShrinking] = useState(false);
  const [smaller, setSmaller] = useState(h?.target_text ?? '');

  function submit(e: FormEvent) {
    e.preventDefault();
    props.onSubmit({
      name: name.trim(),
      type,
      target_text: target.trim() || null,
      trigger_text: trigger.trim() || null,
      reminder_time: reminder || null,
      priority: h?.priority ?? props.nextPriority,
    });
  }

  const success = successText(props.stat);

  return (
    <form className="stack" onSubmit={submit}>
      <h2>{h ? 'Upravit návyk' : 'Nový návyk'}</h2>
      {h && (
        <p className="muted small">
          Úspěšnost za posledních {days(props.stat?.window_days ?? 14)}: {success ?? 'zatím bez dat'}
          {props.stat && props.stat.active_days > 0 && ` (${props.stat.done_days} z ${props.stat.active_days})`}
          {h.shrunk_from && <span className="block">Zmenšeno z: {h.shrunk_from}</span>}
        </p>
      )}
      <label>
        Název
        <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sklenice vody ráno" />
      </label>
      <label>
        Cíl (volitelné)
        <input maxLength={160} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="1 sklenice hned po probuzení" />
      </label>
      <label>
        Spouštěč (volitelné)
        <input maxLength={120} value={trigger} onChange={(e) => setTrigger(e.target.value)} placeholder="po ranní kávě" />
      </label>
      <label>
        Připomínka (volitelné)
        <div className="row">
          <input type="time" value={reminder} onChange={(e) => setReminder(e.target.value)} />
          {reminder && (
            <button type="button" className="link" onClick={() => setReminder('')}>
              Bez připomínky
            </button>
          )}
        </div>
      </label>
      <fieldset>
        <legend>Jak se zapisuje</legend>
        {(['check', 'check_note'] as HabitType[]).map((t) => (
          <label key={t} className="radio">
            <input type="radio" name="type" checked={type === t} onChange={() => setType(t)} />
            {TYPE_LABEL[t]}
          </label>
        ))}
      </fieldset>
      {!h && <p className="muted small">Do série se nový návyk počítá od zítřka.</p>}
      <div className="row">
        <button className="primary">Uložit</button>
        <button type="button" className="link" onClick={props.onCancel}>
          Zpět
        </button>
      </div>

      {h && (
        <div className="stack state-actions">
          <p className="muted small">Stav: {STATE_LABEL[h.state]}</p>
          {ACTIVE.includes(h.state) && !shrinking && (
            <button type="button" onClick={() => setShrinking(true)}>
              Zmenšit
            </button>
          )}
          {shrinking && (
            <div className="card stack-tight full">
              <label className="full">
                Nový, menší cíl
                <input autoFocus maxLength={160} value={smaller} onChange={(e) => setSmaller(e.target.value)} />
              </label>
              <span className="small muted">Okno úspěšnosti 14 dní začne znovu.</span>
              <div className="row">
                <button type="button" className="primary small-btn" disabled={!smaller.trim()} onClick={() => props.onShrink(smaller.trim())}>
                  Zmenšit
                </button>
                <button type="button" className="link" onClick={() => setShrinking(false)}>
                  Zpět
                </button>
              </div>
            </div>
          )}
          {ACTIVE.includes(h.state) && (
            <button type="button" onClick={() => props.onState('paused')}>
              Pozastavit
            </button>
          )}
          {(h.state === 'paused' || h.state === 'archived') && (
            <button type="button" onClick={() => props.onState('learning')}>
              Obnovit (počítá se od zítřka)
            </button>
          )}
          {h.state !== 'archived' && (
            <button type="button" className="danger" onClick={() => confirm('Ukončit návyk? Historie zůstane.') && props.onState('archived')}>
              Ukončit
            </button>
          )}
        </div>
      )}
    </form>
  );
}
