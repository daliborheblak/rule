import { useEffect, useMemo, useState } from 'react';
import { addIdea, getLibrary, listIdeas, startOnboarding, type ChoiceItem, type HabitIdea, type LibraryHabit } from '../../lib/api';
import { habits as habitsWord } from '../../lib/plural';
import { Lazy } from '../lazy/Lazy';
import { NotificationSetup } from '../notifications/NotificationSetup';
import { ResearchNote } from '../progress/ResearchNote';
import { HabitIcon, IconCheck, IconDown, IconMinus, IconPlus, IconUp } from '../../ui/icons';
import { REMINDER_PRESETS, Sheet, TextSheet, TimeSheet, ValueRow } from '../../ui/Sheet';

type Key = `lib:${string}` | `idea:${string}`;
interface Details {
  target_text: string;
  trigger_text: string;
  reminder_time: string;
}

const STEPS = ['Vítej', 'Výběr', 'Pořadí', 'První návyky', 'Připomínky'];
const CATEGORY_CLASS: Record<string, string> = {
  Pohyb: 'c-coral', Spánek: 'c-sky', Mysl: 'c-lilac', Digitální: 'c-sun', Výživa: 'c-leaf', Osobní: 'c-sun',
};

// Onboarding: výběr z knihovny a zásobníku → seřazení → kolika začít → úprava cílů → notifikace.
export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [library, setLibrary] = useState<LibraryHabit[]>([]);
  const [ideas, setIdeas] = useState<HabitIdea[]>([]);
  const [order, setOrder] = useState<Key[]>([]);
  const [startCount, setStartCount] = useState(1);
  const [details, setDetails] = useState<Record<string, Details>>({});
  const [editing, setEditing] = useState<{ key: Key; field: keyof Details } | null>(null);
  const [newIdea, setNewIdea] = useState(false);
  const [renumber, setRenumber] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reloadIdeas = () => listIdeas().then(setIdeas);
  useEffect(() => {
    Promise.all([getLibrary().then(setLibrary), reloadIdeas()]).catch((e) => setError(e.message));
  }, []);

  const byKey = useMemo(() => {
    const m = new Map<Key, { name: string; target: string | null; category: string }>();
    for (const l of library) m.set(`lib:${l.id}`, { name: l.name, target: l.start_version, category: l.category });
    for (const i of ideas) m.set(`idea:${i.id}`, { name: i.name, target: i.target_text, category: 'Moje nápady' });
    return m;
  }, [library, ideas]);

  const toggle = (key: Key) => setOrder((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]));
  const move = (i: number, d: -1 | 1) =>
    setOrder((o) => {
      const n = [...o];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });
  const moveTo = (from: number, to: number) =>
    setOrder((o) => {
      const n = [...o];
      const [item] = n.splice(from, 1);
      n.splice(to, 0, item);
      return n;
    });
  const detail = (key: Key): Details => details[key] ?? { target_text: byKey.get(key)?.target ?? '', trigger_text: '', reminder_time: '' };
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
  const nav = (back: number, next: number | null, nextLabel = 'Dál', disabled = false) => (
    <div className="sticky-actions">
      <button type="button" className="btn ghost" onClick={() => setStep(back)}>
        Zpět
      </button>
      {next !== null ? (
        <button className="btn sun" disabled={disabled} onClick={() => setStep(next)}>
          {nextLabel}
        </button>
      ) : (
        <button className="btn primary" disabled={busy} onClick={finish}>
          {busy ? 'Ukládám…' : 'Začít'}
        </button>
      )}
    </div>
  );

  return (
    <main className="screen">
      <ol className="steps" aria-label="Postup">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'active' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
            <span className="sr-only">{s}</span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <section className="stack center" style={{ paddingTop: 24 }}>
          <Lazy mood="content" size={132} />
          <h1 className="title">Vítej v RULE</h1>
          <p style={{ fontWeight: 600, fontSize: 17 }}>
            Návyky tu přibývají postupně. Začneš jedním nebo pár malými návyky. Další přibude, až ti ten nejnovější půjde sám (aspoň 80 % dní
            za dva týdny) a potvrdíš, že na další máš chuť.
          </p>
          <span className="chip c-leaf">Pro sérii stačí splnit polovinu dnešních návyků</span>
          <button className="btn sun block" style={{ marginTop: 8 }} onClick={() => setStep(1)}>
            Vybrat návyky
          </button>
        </section>
      )}

      {step === 1 && (
        <section className="stack">
          <div className="stack-tight">
            <h1 className="title" style={{ fontSize: 28 }}>K čemu se chceš dostat?</h1>
            <p className="muted" style={{ fontWeight: 600 }}>Klidně vyber víc. Potom je seřadíš a zvolíš, s kolika začneš.</p>
          </div>
          {categories.map((cat) => (
            <div key={cat} className="stack-tight" style={{ gap: 10 }}>
              <span><span className={`chip ${CATEGORY_CLASS[cat] ?? ''}`}>{cat}</span></span>
              {library.filter((l) => l.category === cat).map((l) => (
                <SelectCard key={l.id} selected={order.includes(`lib:${l.id}`)} onToggle={() => toggle(`lib:${l.id}`)}
                  title={l.name} subtitle={l.start_version} category={l.category}>
                  <ResearchNote note={l.research_note} evidence={l.evidence} sourceText={l.source_text} sourceUrl={l.source_url} />
                </SelectCard>
              ))}
            </div>
          ))}
          <div className="stack-tight" style={{ gap: 10 }}>
            <span><span className="chip c-leaf">Moje nápady</span></span>
            {ideas.map((i) => (
              <SelectCard key={i.id} selected={order.includes(`idea:${i.id}`)} onToggle={() => toggle(`idea:${i.id}`)}
                title={i.name} subtitle={i.target_text} />
            ))}
            <button className="btn ghost dashed" onClick={() => setNewIdea(true)}>
              <IconPlus size={18} /> Vlastní návyk
            </button>
          </div>
          {nav(0, 2, `Dál · ${habitsWord(order.length)}`, order.length === 0)}
        </section>
      )}

      {step === 2 && (
        <section className="stack">
          <div className="stack-tight">
            <h1 className="title" style={{ fontSize: 28 }}>Seřaď podle priority</h1>
            <p className="muted" style={{ fontWeight: 600 }}>Nahoře to, na co se těšíš nejvíc. Další návyky ti Lazy nabídne v tomhle pořadí.</p>
          </div>
          <ol className="order-list">
            {order.map((key, i) => (
              <li key={key} className={i < count ? 'order-item starting' : 'order-item'}>
                <button type="button" className="order-num" aria-label={`Pořadí ${i + 1}, změnit`} onClick={() => setRenumber(i)}>
                  {i + 1}
                </button>
                <span className="order-name">
                  {byKey.get(key)?.name}
                  <span className="block" style={{ marginTop: 4 }}>
                    <span className={`chip sm ${i < count ? 'c-leaf' : ''}`}>{i < count ? 'začne zítra' : 'později'}</span>
                  </span>
                </span>
                <button className="icon-btn plain" aria-label="Posunout výš" disabled={i === 0} onClick={() => move(i, -1)}>
                  <IconUp />
                </button>
                <button className="icon-btn plain" aria-label="Posunout níž" disabled={i === order.length - 1} onClick={() => move(i, 1)}>
                  <IconDown />
                </button>
              </li>
            ))}
          </ol>
          <div className="card pad row space">
            <span style={{ fontWeight: 800 }}>Začít s</span>
            <div className="stepper">
              <button className="icon-btn plain" aria-label="Ubrat návyk" disabled={count <= 1} onClick={() => setStartCount(count - 1)}>
                <IconMinus size={18} />
              </button>
              <strong className="h" style={{ fontSize: 20 }} aria-live="polite">{habitsWord(count)}</strong>
              <button className="icon-btn plain" aria-label="Přidat návyk" disabled={count >= order.length} onClick={() => setStartCount(count + 1)}>
                <IconPlus size={18} />
              </button>
            </div>
          </div>
          {count > 2 && <p className="small muted" style={{ fontWeight: 600 }}>Víc návyků najednou se drží hůř. Rozhoduješ ty.</p>}
          {nav(1, 3)}
        </section>
      )}

      {step === 3 && (
        <section className="stack">
          <div className="stack-tight">
            <h1 className="title" style={{ fontSize: 28 }}>Nastav první {count === 1 ? 'návyk' : 'návyky'}</h1>
            <p className="muted" style={{ fontWeight: 600 }}>Cíl si uprav podle sebe. {count === 1 ? 'Začíná' : 'Začínají'} zítra.</p>
          </div>
          {order.slice(0, count).map((key) => {
            const d = detail(key);
            const info = byKey.get(key);
            return (
              <div key={key} className="stack-tight" style={{ gap: 8 }}>
                <div className="row" style={{ gap: 10 }}>
                  <HabitIcon name={info?.name ?? ''} category={info?.category} size={40} />
                  <span className="h" style={{ fontSize: 20, fontWeight: 800 }}>{info?.name}</span>
                </div>
                <div className="card rows">
                  <ValueRow label="Cíl" value={d.target_text} placeholder="Doplnit" onClick={() => setEditing({ key, field: 'target_text' })} />
                  <ValueRow label="Spouštěč" value={d.trigger_text} placeholder="Volitelné" onClick={() => setEditing({ key, field: 'trigger_text' })} />
                  <ValueRow label="Připomínka" value={d.reminder_time ? <span className="chip sm c-sun">{d.reminder_time.replace(/^0(\d):/, '$1:')}</span> : null}
                    placeholder="Vypnutá" onClick={() => setEditing({ key, field: 'reminder_time' })} />
                </div>
              </div>
            );
          })}
          {nav(2, 4)}
        </section>
      )}

      {step === 4 && (
        <section className="stack">
          <h1 className="title" style={{ fontSize: 28 }}>Připomínky</h1>
          <div className="card pad">
            <NotificationSetup />
          </div>
          {nav(3, null)}
        </section>
      )}

      {error && <p className="error">{error}</p>}

      {editing && editing.field === 'reminder_time' && (
        <TimeSheet title="Připomínka" hint={byKey.get(editing.key)?.name} value={detail(editing.key).reminder_time || null}
          presets={REMINDER_PRESETS} noneLabel="Bez připomínky" onClose={() => setEditing(null)}
          onSave={(t) => { setDetail(editing.key, { reminder_time: t ?? '' }); setEditing(null); }} />
      )}
      {editing && editing.field !== 'reminder_time' && (
        <TextSheet
          title={editing.field === 'target_text' ? 'Cíl' : 'Spouštěč'}
          hint={byKey.get(editing.key)?.name}
          value={detail(editing.key)[editing.field]}
          placeholder={editing.field === 'target_text' ? 'Co přesně uděláš' : 'po ranní kávě'}
          maxLength={editing.field === 'target_text' ? 160 : 120}
          onClose={() => setEditing(null)}
          onSave={(v) => { setDetail(editing.key, { [editing.field]: v }); setEditing(null); }}
        />
      )}
      {renumber !== null && order[renumber] && (
        <PositionSheet name={byKey.get(order[renumber])?.name ?? ''} current={renumber + 1} max={order.length}
          onClose={() => setRenumber(null)}
          onSave={(pos) => { moveTo(renumber, pos - 1); setRenumber(null); }} />
      )}
      {newIdea && (
        <TextSheet title="Vlastní návyk" hint="Přibude mezi tvé nápady, pak ho zaškrtni." value="" placeholder="Např. Čtení 10 minut" maxLength={80} required
          onClose={() => setNewIdea(false)}
          onSave={async (name) => {
            setNewIdea(false);
            try {
              await addIdea({ name, type: 'check', target_text: null, trigger_text: null });
              await reloadIdeas();
            } catch (e) {
              setError((e as Error).message);
            }
          }} />
      )}
    </main>
  );
}

// Pořadí napsané číslem místo posouvání šipkami.
function PositionSheet(props: { name: string; current: number; max: number; onSave: (pos: number) => void; onClose: () => void }) {
  const [v, setV] = useState(String(props.current));
  const n = Number(v);
  const valid = /^\d+$/.test(v) && n >= 1 && n <= props.max;
  return (
    <Sheet title="Pořadí" hint={props.name} onClose={props.onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (valid) props.onSave(n); }}>
        <input className="input" inputMode="numeric" pattern="[0-9]*" autoFocus maxLength={3} value={v}
          onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value.trim())} aria-label={`Pořadí od 1 do ${props.max}`} />
        <p className={valid || !v ? 'small muted' : 'error small'} style={{ marginTop: -8, fontWeight: 600 }}>
          Napiš číslo od 1 do {props.max}. Ostatní návyky se posunou.
        </p>
        <div className="row" style={{ gap: 12 }}>
          <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={props.onClose}>Zrušit</button>
          <button type="submit" className="btn primary" style={{ flex: 1 }} disabled={!valid}>Uložit</button>
        </div>
      </form>
    </Sheet>
  );
}

function SelectCard(props: {
  selected: boolean;
  onToggle: () => void;
  title: string;
  subtitle: string | null;
  category?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={props.selected ? 'select-card selected' : 'select-card'}>
      <button className="select-main" aria-pressed={props.selected} onClick={props.onToggle}>
        <HabitIcon name={props.title} category={props.category} size={40} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="habit-name block">{props.title}</span>
          {props.subtitle && <span className="habit-sub block">{props.subtitle}</span>}
        </span>
        <span className="box" aria-hidden="true">{props.selected && <IconCheck size={16} stroke={3.2} />}</span>
      </button>
      {props.children}
    </div>
  );
}
