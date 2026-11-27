import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createHabit, listHabits, updateHabit, type Habit, type HabitInput, type HabitState, type HabitType } from '../../lib/api';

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

export function HabitsScreen() {
  const [items, setItems] = useState<Habit[] | null>(null);
  const [editing, setEditing] = useState<Habit | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await listHabits());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function run(fn: () => Promise<void>) {
    try {
      await fn();
      setEditing(null);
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
          nextPriority={(items?.length ?? 0) + 1}
          onCancel={() => setEditing(null)}
          onSubmit={(input) => run(() => (editing === 'new' ? createHabit(input) : updateHabit(editing.id, input)))}
          onState={(state) => editing !== 'new' && run(() => updateHabit(editing.id, { state }))}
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
      {items && items.length === 0 && <p className="muted">Začni jedním malým návykem. Stačí málo.</p>}
      <HabitList items={active} onOpen={setEditing} />
      {other.length > 0 && (
        <>
          <h3 className="muted">Pozastavené a ukončené</h3>
          <HabitList items={other} onOpen={setEditing} />
        </>
      )}
    </main>
  );
}

function HabitList({ items, onOpen }: { items: Habit[]; onOpen: (h: Habit) => void }) {
  return (
    <ul className="plain-list">
      {items.map((h) => (
        <li key={h.id}>
          <button className="list-item" onClick={() => onOpen(h)}>
            <span>{h.name}</span>
            <span className="muted small">{STATE_LABEL[h.state]}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function HabitForm(props: {
  habit: Habit | null;
  nextPriority: number;
  onCancel: () => void;
  onSubmit: (input: HabitInput) => void;
  onState: (s: HabitState) => void;
}) {
  const h = props.habit;
  const [name, setName] = useState(h?.name ?? '');
  const [type, setType] = useState<HabitType>(h?.type ?? 'check');
  const [trigger, setTrigger] = useState(h?.trigger_text ?? '');
  const [reminder, setReminder] = useState(h?.reminder_time?.slice(0, 5) ?? '');

  function submit(e: FormEvent) {
    e.preventDefault();
    props.onSubmit({
      name: name.trim(),
      type,
      trigger_text: trigger.trim() || null,
      reminder_time: reminder || null,
      priority: h?.priority ?? props.nextPriority,
    });
  }

  return (
    <form className="stack" onSubmit={submit}>
      <h2>{h ? 'Upravit návyk' : 'Nový návyk'}</h2>
      <label>
        Název
        <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sklenice vody ráno" />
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
