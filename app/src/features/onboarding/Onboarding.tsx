import { useEffect, useMemo, useState } from 'react';
import {
  addIdea,
  getLibrary,
  listIdeas,
  startOnboarding,
  type ChoiceItem,
  type HabitIdea,
  type HabitType,
  type LibraryHabit,
} from '../../lib/api';
import { habits as habitsWord } from '../../lib/plural';
import { Lazy } from '../lazy/Lazy';
import { NotificationSetup } from '../notifications/NotificationSetup';
import { ResearchNote } from '../progress/ResearchNote';

type Key = `lib:${string}` | `idea:${string}`;
interface Details {
  target_text: string;
  trigger_text: string;
  reminder_time: string;
}

const STEPS = ['Vítej', 'Výběr', 'Pořadí', 'První návyky', 'Připomínky'];

// Onboarding: výběr z knihovny a zásobníku → seřazení → kolika začít → úprava cílů → notifikace.
export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [library, setLibrary] = useState<LibraryHabit[]>([]);
  const [ideas, setIdeas] = useState<HabitIdea[]>([]);
  const [order, setOrder] = useState<Key[]>([]);
  const [startCount, setStartCount] = useState(1);
  const [details, setDetails] = useState<Record<string, Details>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reloadIdeas = () => listIdeas().then(setIdeas);
  useEffect(() => {
    Promise.all([getLibrary().then(setLibrary), reloadIdeas()]).catch((e) => setError(e.message));
  }, []);

  const byKey = useMemo(() => {
    const m = new Map<Key, { name: string; target: string | null; category: string; lib?: LibraryHabit }>();
    for (const l of library) m.set(`lib:${l.id}`, { name: l.name, target: l.start_version, category: l.category, lib: l });
    for (const i of ideas) m.set(`idea:${i.id}`, { name: i.name, target: i.target_text, category: 'Moje nápady' });
    return m;
  }, [library, ideas]);

  function toggle(key: Key) {
    setOrder((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]));
  }
  function move(i: number, d: -1 | 1) {
    setOrder((o) => {
      const n = [...o];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });
  }
  const detail = (key: Key): Details =>
    details[key] ?? { target_text: byKey.get(key)?.target ?? '', trigger_text: '', reminder_time: '' };
  const setDetail = (key: Key, patch: Partial<Details>) => setDetails((d) => ({ ...d, [key]: { ...detail(key), ...patch } }));

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      const items: ChoiceItem[] = order.map((key, i) => {
        const [kind, id] = key.split(':') as ['lib' | 'idea', string];
        const base = kind === 'lib' ? { library_habit_id: id } : { idea_id: id };
        if (i >= startCount) return base;
        const d = detail(key);
        return { ...base, target_text: d.target_text, trigger_text: d.trigger_text, reminder_time: d.reminder_time };
      });
      await startOnboarding(items, startCount);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const categories = [...new Set(library.map((l) => l.category))];
  const count = Math.min(startCount, order.length);

  return (
    <main className="screen onboarding">
      <ol className="steps" aria-label="Postup">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'active' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
            <span className="sr-only">{s}</span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <section className="stack center">
          <Lazy mood="content" size={120} />
          <h1>Vítej v RULE</h1>
          <p>
            Návyky tu přibývají postupně. Začneš jedním nebo pár malými kroky; další přijde, až ti ty první půjdou samy
            (aspoň 80 % dní za dva týdny) a potvrdíš, že na něj máš chuť.
          </p>
          <p className="muted small">Pro udržení série stačí splnit polovinu dnešních návyků.</p>
          <button className="primary" onClick={() => setStep(1)}>
            Vybrat návyky
          </button>
        </section>
      )}

      {step === 1 && (
        <section className="stack">
          <h2>Vyber, k čemu se chceš dostat</h2>
          <p className="muted small">Klidně víc návyků. V dalším kroku je seřadíš a zvolíš, kolika začneš hned.</p>
          {categories.map((cat) => (
            <div key={cat} className="stack-tight full">
              <h3>{cat}</h3>
              {library
                .filter((l) => l.category === cat)
                .map((l) => (
                  <SelectCard key={l.id} selected={order.includes(`lib:${l.id}`)} onToggle={() => toggle(`lib:${l.id}`)}
                    title={l.name} subtitle={l.start_version}>
                    <ResearchNote note={l.research_note} evidence={l.evidence} sourceText={l.source_text} sourceUrl={l.source_url} />
                  </SelectCard>
                ))}
            </div>
          ))}
          <div className="stack-tight full">
            <h3>Moje nápady</h3>
            {ideas.map((i) => (
              <SelectCard key={i.id} selected={order.includes(`idea:${i.id}`)} onToggle={() => toggle(`idea:${i.id}`)}
                title={i.name} subtitle={i.target_text} />
            ))}
            <NewIdea
              onAdd={async (name, type, target) => {
                await addIdea({ name, type, target_text: target || null, trigger_text: null });
                await reloadIdeas();
              }}
            />
          </div>
          <div className="sticky-actions">
            <button type="button" className="link" onClick={() => setStep(0)}>
              Zpět
            </button>
            <button className="primary" disabled={order.length === 0} onClick={() => setStep(2)}>
              Dál ({habitsWord(order.length)})
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="stack">
          <h2>Seřaď podle priority</h2>
          <p className="muted small">Nahoře to, na co se těšíš nejvíc. Další návyky ti Lazy bude nabízet v tomhle pořadí.</p>
          <ol className="order-list">
            {order.map((key, i) => (
              <li key={key} className={i < count ? 'starting' : ''}>
                <span className="order-num">{i + 1}.</span>
                <span className="order-name">
                  {byKey.get(key)?.name}
                  <span className="muted small"> · {i < count ? 'začne hned' : 'později'}</span>
                </span>
                <button className="small-btn" aria-label="Posunout výš" disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button className="small-btn" aria-label="Posunout níž" disabled={i === order.length - 1} onClick={() => move(i, 1)}>
                  ↓
                </button>
              </li>
            ))}
          </ol>
          <div className="row space">
            <span>Začít hned s</span>
            <div className="row">
              <button className="small-btn" aria-label="Méně" disabled={count <= 1} onClick={() => setStartCount(count - 1)}>
                −
              </button>
              <strong aria-live="polite">{habitsWord(count)}</strong>
              <button className="small-btn" aria-label="Víc" disabled={count >= order.length} onClick={() => setStartCount(count + 1)}>
                +
              </button>
            </div>
          </div>
          {count > 2 && <p className="muted small">Víc návyků najednou se drží hůř. Rozhoduješ ty.</p>}
          <div className="sticky-actions">
            <button type="button" className="link" onClick={() => setStep(1)}>
              Zpět
            </button>
            <button className="primary" onClick={() => setStep(3)}>
              Dál
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="stack">
          <h2>Nastav první {count === 1 ? 'návyk' : 'návyky'}</h2>
          <p className="muted small">Cíl si uprav podle sebe. Začínají zítra.</p>
          {order.slice(0, count).map((key) => {
            const d = detail(key);
            return (
              <fieldset key={key} className="card stack-tight full">
                <legend className="habit-name">{byKey.get(key)?.name}</legend>
                <label className="full">
                  Cíl
                  <input maxLength={160} value={d.target_text} onChange={(e) => setDetail(key, { target_text: e.target.value })} />
                </label>
                <label className="full">
                  Spouštěč (volitelné)
                  <input maxLength={120} placeholder="po ranní kávě" value={d.trigger_text}
                    onChange={(e) => setDetail(key, { trigger_text: e.target.value })} />
                </label>
                <label className="full">
                  Připomínka (volitelné)
                  <input type="time" value={d.reminder_time} onChange={(e) => setDetail(key, { reminder_time: e.target.value })} />
                </label>
              </fieldset>
            );
          })}
          <div className="sticky-actions">
            <button type="button" className="link" onClick={() => setStep(2)}>
              Zpět
            </button>
            <button className="primary" onClick={() => setStep(4)}>
              Dál
            </button>
          </div>
        </section>
      )}

      {step === 4 && (
        <section className="stack">
          <h2>Připomínky</h2>
          <NotificationSetup />
          <div className="sticky-actions">
            <button type="button" className="link" onClick={() => setStep(3)}>
              Zpět
            </button>
            <button className="primary" disabled={busy} onClick={finish}>
              {busy ? 'Ukládám…' : 'Začít'}
            </button>
          </div>
        </section>
      )}

      {error && <p className="error">{error}</p>}
    </main>
  );
}

function SelectCard(props: {
  selected: boolean;
  onToggle: () => void;
  title: string;
  subtitle: string | null;
  children?: React.ReactNode;
}) {
  return (
    <div className={props.selected ? 'select-card selected' : 'select-card'}>
      <button className="select-main" aria-pressed={props.selected} onClick={props.onToggle}>
        <span className="select-box" aria-hidden>
          {props.selected ? '✓' : ''}
        </span>
        <span>
          <span className="habit-name">{props.title}</span>
          {props.subtitle && <span className="muted small block">{props.subtitle}</span>}
        </span>
      </button>
      {props.children}
    </div>
  );
}

function NewIdea({ onAdd }: { onAdd: (name: string, type: HabitType, target: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [withNote, setWithNote] = useState(false);
  return (
    <form
      className="card stack-tight full"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        await onAdd(name.trim(), withNote ? 'check_note' : 'check', target.trim());
        setName('');
        setTarget('');
        setWithNote(false);
      }}
    >
      <label className="full">
        Vlastní návyk
        <input maxLength={80} placeholder="Název" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <input maxLength={160} placeholder="Cíl, např. 10 minut čtení" value={target} onChange={(e) => setTarget(e.target.value)} />
      <label className="radio">
        <input type="checkbox" checked={withNote} onChange={(e) => setWithNote(e.target.checked)} />
        Zapisovat k němu poznámku
      </label>
      <button className="small-btn" disabled={!name.trim()}>
        Přidat do nápadů
      </button>
    </form>
  );
}
