import { useCallback, useEffect, useState } from 'react';
import {
  addIdea,
  createHabit,
  deleteIdea,
  getHabitStats,
  getLazyLine,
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
import { days, habits as habitsWord } from '../../lib/plural';
import { IconBack, IconDown, IconPlus, IconShrink, IconUp, SuccessRing } from '../../ui/icons';
import { OptionSheet, REMINDER_PRESETS, Sheet, TextSheet, TimeSheet, ValueRow } from '../../ui/Sheet';
import { Lazy, type Mood } from '../lazy/Lazy';

const TYPE_LABEL: Record<HabitType, string> = { check: 'Odškrtnutí', check_note: 'S poznámkou', quantity: 'Množství' };

const STATE: Record<HabitState, { label: string; cls: string }> = {
  planned: { label: 'Naplánovaný', cls: '' },
  learning: { label: 'V učení', cls: 'c-sun' },
  stable: { label: 'Stabilní', cls: 'c-leaf' },
  mastered: { label: 'Zvládnutý', cls: 'c-lilac' },
  paused: { label: 'Pozastavený', cls: 'c-sky' },
  archived: { label: 'Ukončený', cls: '' },
};

const ACTIVE: HabitState[] = ['learning', 'stable', 'mastered'];
const pctOf = (s?: HabitStat) => (s && s.active_days ? Math.round((s.done_days / s.active_days) * 100) : null);
const hhmm = (t: string | null) => (t ? t.slice(0, 5).replace(/^0(\d):/, '$1:') : null);

export function HabitsScreen() {
  const [items, setItems] = useState<Habit[] | null>(null);
  const [stats, setStats] = useState<Record<string, HabitStat>>({});
  const [ideas, setIdeas] = useState<HabitIdea[]>([]);
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const [showOther, setShowOther] = useState(false);
  const [ideaSheet, setIdeaSheet] = useState<HabitIdea | 'new' | null>(null);
  const [warnExtra, setWarnExtra] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [h, s, i] = await Promise.all([listHabits(), getHabitStats(), listIdeas()]);
      setItems(h);
      setStats(Object.fromEntries(s.map((x) => [x.habit_id, x])));
      setIdeas(i);
      setError(null);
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
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const current = items?.find((h) => h.id === open);
  if (open === 'new') {
    return (
      <NewHabit
        nextPriority={(items?.reduce((m, h) => Math.max(m, h.priority), 0) ?? 0) + 1}
        onBack={() => setOpen(null)}
        onCreate={(input) => run(async () => { await createHabit(input); setOpen(null); })}
        error={error}
      />
    );
  }
  if (current) {
    return (
      <HabitDetail
        habit={current}
        stat={stats[current.id]}
        onBack={() => setOpen(null)}
        onPatch={(patch) => run(() => updateHabit(current.id, patch))}
        onShrink={(text) => run(() => shrinkHabit(current.id, text))}
        error={error}
      />
    );
  }

  const active = items?.filter((h) => ACTIVE.includes(h.state)) ?? [];
  const other = items?.filter((h) => !ACTIVE.includes(h.state)) ?? [];

  return (
    <main className="screen">
      <div className="row space">
        <h1 className="title">Návyky</h1>
        <button className="icon-btn sun" aria-label="Nový návyk" onClick={() => (active.length > 0 ? setWarnExtra(true) : setOpen('new'))}>
          <IconPlus />
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {!items && <p className="muted">Načítám…</p>}
      {items && active.length === 0 && <p className="muted" style={{ fontWeight: 600 }}>Začni jedním malým návykem. Stačí málo.</p>}

      {active.length > 0 && <HabitRows items={active} stats={stats} onOpen={setOpen} />}

      {other.length > 0 && (
        <>
          <button className="soft-row gap-more" aria-expanded={showOther} onClick={() => setShowOther(!showOther)}>
            Pozastavené a ukončené · {other.length}
            {showOther ? <IconUp /> : <IconDown />}
          </button>
          {showOther && <HabitRows items={other} stats={stats} onOpen={setOpen} />}
        </>
      )}

      <section className="stack-tight gap-more">
        <h2 style={{ fontSize: 22 }}>Zásobník nápadů</h2>
        <p className="small muted" style={{ fontWeight: 600 }}>Lazy ti je nabídne, až přijde čas na další návyk.</p>
        <div className="ideas" style={{ marginTop: 4 }}>
          {ideas.map((i, n) => (
            <button key={i.id} className={`idea ${['c-lilac', 'c-sky', 'c-coral', 'c-sun', 'c-leaf'][n % 5]}`} onClick={() => setIdeaSheet(i)}>
              {i.name}
              {i.target_text && <span style={{ fontWeight: 600 }}>· {i.target_text}</span>}
            </button>
          ))}
          <button className="idea add" onClick={() => setIdeaSheet('new')}>
            <IconPlus size={16} /> Přidat nápad
          </button>
        </div>
      </section>

      {warnExtra && (
        <ExtraHabitWarning
          learning={active.filter((h) => h.state === 'learning').length}
          onCancel={() => setWarnExtra(false)}
          onConfirm={() => { setWarnExtra(false); setOpen('new'); }}
        />
      )}

      {ideaSheet === 'new' && (
        <TextSheet title="Nový nápad" hint="Třeba „Čtení 10 minut“." value="" maxLength={80} required placeholder="Název návyku"
          onClose={() => setIdeaSheet(null)}
          onSave={(name) => { setIdeaSheet(null); run(() => addIdea({ name, type: 'check', target_text: null, trigger_text: null })); }} />
      )}
      {ideaSheet && ideaSheet !== 'new' && (
        <OptionSheet title={ideaSheet.name} hint={ideaSheet.target_text ?? undefined} value=""
          options={[{ value: 'delete', label: 'Smazat nápad' }, { value: 'keep', label: 'Nechat v zásobníku' }]}
          onClose={() => setIdeaSheet(null)}
          onPick={(v) => {
            const idea = ideaSheet;
            setIdeaSheet(null);
            if (v === 'delete') run(() => deleteIdea(idea.id));
          }} />
      )}
    </main>
  );
}

function HabitRows({ items, stats, onOpen }: { items: Habit[]; stats: Record<string, HabitStat>; onOpen: (id: string) => void }) {
  return (
    <div className="card rows">
      {items.map((h) => (
        <button key={h.id} className="list-row" onClick={() => onOpen(h.id)}>
          <SuccessRing pct={pctOf(stats[h.id])} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="habit-name block">{h.name}</span>
            {h.target_text && <span className="habit-sub block">{h.target_text}{h.shrunk_from ? ' · zmenšeno' : ''}</span>}
          </span>
          <span className={`chip sm ${STATE[h.state].cls}`}>{STATE[h.state].label}</span>
        </button>
      ))}
    </div>
  );
}

type Field = 'name' | 'target' | 'trigger' | 'reminder' | 'type' | 'shrink' | null;

function FieldSheets(props: {
  field: Field;
  values: { name: string; target: string | null; trigger: string | null; reminder: string | null; type: HabitType };
  onClose: () => void;
  onSave: (patch: Partial<HabitInput>) => void;
  onShrink?: (text: string) => void;
}) {
  const { field, values, onClose, onSave } = props;
  if (field === 'name')
    return <TextSheet title="Název" value={values.name} maxLength={80} required placeholder="Sklenice vody ráno" onClose={onClose}
      onSave={(v) => onSave({ name: v })} />;
  if (field === 'target')
    return <TextSheet title="Cíl" hint="Konkrétní a malý, třeba „1 sklenice hned po probuzení“." value={values.target ?? ''} maxLength={160}
      placeholder="Co přesně uděláš" onClose={onClose} onSave={(v) => onSave({ target_text: v || null })} />;
  if (field === 'trigger')
    return <TextSheet title="Spouštěč" hint="Na co návyk navážeš." value={values.trigger ?? ''} maxLength={120} placeholder="po ranní kávě"
      onClose={onClose} onSave={(v) => onSave({ trigger_text: v || null })} />;
  if (field === 'reminder')
    return <TimeSheet title="Připomínka" hint="Lazy se ozve jen, když návyk ještě nebude odškrtnutý." value={values.reminder?.slice(0, 5) ?? null}
      presets={REMINDER_PRESETS} noneLabel="Bez připomínky" onClose={onClose} onSave={(v) => onSave({ reminder_time: v })} />;
  if (field === 'type')
    return <OptionSheet title="Zapisování" value={values.type} onClose={onClose} onPick={(v) => onSave({ type: v })}
      options={[
        { value: 'check' as HabitType, label: 'Odškrtnutí', sub: 'Jedno klepnutí' },
        { value: 'check_note' as HabitType, label: 'S poznámkou', sub: 'Hotovo + krátký text, třeba co to bylo' },
      ]} />;
  if (field === 'shrink' && props.onShrink)
    return <TextSheet title="Zmenšit cíl" hint={`Teď: ${values.target ?? values.name}. Okno 14 dní začne znovu.`} value={values.target ?? ''}
      maxLength={160} required onClose={onClose} onSave={props.onShrink} />;
  return null;
}

function HabitDetail(props: {
  habit: Habit;
  stat: HabitStat | undefined;
  onBack: () => void;
  onPatch: (patch: Partial<HabitInput & { state: HabitState }>) => void;
  onShrink: (text: string) => void;
  error: string | null;
}) {
  const h = props.habit;
  const [field, setField] = useState<Field>(null);
  const pct = pctOf(props.stat);
  const isActive = ACTIVE.includes(h.state);

  return (
    <main className="screen">
      <div className="row" style={{ gap: 12 }}>
        <button className="icon-btn plain" style={{ marginLeft: -12 }} aria-label="Zpět na návyky" onClick={props.onBack}>
          <IconBack />
        </button>
        <h1 className="title" style={{ fontSize: 30, overflowWrap: 'anywhere' }}>{h.name}</h1>
      </div>

      <section className="card detail-hero">
        <SuccessRing pct={pct} size={96} label={pct === null ? 'Zatím bez dat' : `Úspěšnost ${pct} procent`} />
        <div className="stack-tight">
          <span style={{ fontWeight: 800 }}>
            {props.stat && props.stat.active_days ? `${props.stat.done_days} z ${props.stat.active_days} dní` : 'Zatím bez uzavřených dní'}
          </span>
          <span className="small" style={{ fontWeight: 600 }}>za posledních {days(props.stat?.window_days ?? 14)}</span>
          <span className="row wrap" style={{ gap: 6 }}>
            <span className={`chip sm ${STATE[h.state].cls}`}>{STATE[h.state].label}</span>
            {h.shrunk_from && <span className="chip sm">Zmenšeno z: {h.shrunk_from}</span>}
          </span>
        </div>
      </section>

      <div className="card rows">
        <ValueRow label="Cíl" value={h.target_text} placeholder="Doplnit" onClick={() => setField('target')} />
        <ValueRow label="Spouštěč" value={h.trigger_text} placeholder="Doplnit" onClick={() => setField('trigger')} />
        <ValueRow label="Připomínka" value={h.reminder_time ? <span className="chip sm c-sun">{hhmm(h.reminder_time)}</span> : null}
          placeholder="Vypnutá" onClick={() => setField('reminder')} />
        <ValueRow label="Zapisování" value={TYPE_LABEL[h.type]} onClick={() => setField('type')} />
        <ValueRow label="Název" value={h.name} onClick={() => setField('name')} />
      </div>

      {props.error && <p className="error">{props.error}</p>}

      <div className="stack-tight gap-more" style={{ gap: 12 }}>
        {isActive && (
          <button className="btn sun block" onClick={() => setField('shrink')}>
            <IconShrink /> Zmenšit cíl
          </button>
        )}
        <div className="row" style={{ gap: 12 }}>
          {isActive && (
            <button className="btn" style={{ flex: 1 }} onClick={() => props.onPatch({ state: 'paused' })}>
              Pozastavit
            </button>
          )}
          {(h.state === 'paused' || h.state === 'archived') && (
            <button className="btn primary" style={{ flex: 1 }} onClick={() => props.onPatch({ state: 'learning' })}>
              Obnovit
            </button>
          )}
          {h.state !== 'archived' && (
            <button className="btn danger" style={{ flex: 1 }}
              onClick={() => confirm(`Ukončit „${h.name}“? Zmizí z Dneška, historie zůstane.`) && props.onPatch({ state: 'archived' })}>
              Ukončit
            </button>
          )}
        </div>
        <p className="small muted center" style={{ fontWeight: 600 }}>
          {h.state === 'paused' || h.state === 'archived' ? 'Obnovený návyk se počítá od zítřka.' : 'Ukončený návyk zmizí z Dneška, historie zůstane.'}
        </p>
      </div>

      <FieldSheets
        field={field}
        values={{ name: h.name, target: h.target_text, trigger: h.trigger_text, reminder: h.reminder_time, type: h.type }}
        onClose={() => setField(null)}
        onSave={(patch) => { setField(null); props.onPatch(patch); }}
        onShrink={(text) => { setField(null); props.onShrink(text); }}
      />
    </main>
  );
}

// Upozornění před návykem navíc (mimo běžné odemykání). Vychází z výzkumu:
// zautomatizování návyku trvá v průměru kolem 66 dní (Lally a kol., 2009)
// a víc nových změn najednou snižuje šanci, že se udrží kterákoli z nich.
// Mluví Lazy (hláška ze šablon „Návyk navíc“), pod ním krátké vysvětlení.
function ExtraHabitWarning(props: { learning: number; onCancel: () => void; onConfirm: () => void }) {
  const [line, setLine] = useState<{ mood: Mood; text: string } | null>(null);
  useEffect(() => {
    getLazyLine('extra_habit').then(setLine).catch(() => undefined);
  }, []);

  return (
    <Sheet title="Návyk navíc?" onClose={props.onCancel}>
      <div className="lazy-q">
        <Lazy mood={line?.mood ?? 'calm'} size={64} />
        <p className="lazy-say">{line?.text ?? '…'}</p>
      </div>
      <div className="stack-tight small muted" style={{ fontWeight: 600 }}>
        {props.learning > 0 && <p>Teď si zvykáš na {habitsWord(props.learning)}.</p>}
        <p>
          Než se návyk zaběhne a jde sám, trvá to podle výzkumů zhruba dva měsíce. Každý nový mezitím ubírá pozornost těm, které se teprve
          usazují, a když se přidá moc najednou, často se nedrží žádný. Jestli máš pocit, že to zvládáš, klidně přidej, jen ať je malý.
        </p>
      </div>
      <div className="row" style={{ gap: 10 }}>
        <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={props.onCancel}>
          Radši počkám
        </button>
        <button type="button" className="btn primary" style={{ flex: 1 }} onClick={props.onConfirm}>
          Přesto přidat
        </button>
      </div>
    </Sheet>
  );
}

function NewHabit(props: { nextPriority: number; onBack: () => void; onCreate: (input: HabitInput) => void; error: string | null }) {
  const [v, setV] = useState({ name: '', target: null as string | null, trigger: null as string | null, reminder: null as string | null, type: 'check' as HabitType });
  const [field, setField] = useState<Field>('name');

  return (
    <main className="screen">
      <div className="row" style={{ gap: 12 }}>
        <button className="icon-btn plain" style={{ marginLeft: -12 }} aria-label="Zpět na návyky" onClick={props.onBack}>
          <IconBack />
        </button>
        <h1 className="title" style={{ fontSize: 30 }}>Nový návyk</h1>
      </div>

      <div className="card rows">
        <ValueRow label="Název" value={v.name} placeholder="Doplnit" onClick={() => setField('name')} />
        <ValueRow label="Cíl" value={v.target} placeholder="Volitelné" onClick={() => setField('target')} />
        <ValueRow label="Spouštěč" value={v.trigger} placeholder="Volitelné" onClick={() => setField('trigger')} />
        <ValueRow label="Připomínka" value={v.reminder ? <span className="chip sm c-sun">{hhmm(v.reminder)}</span> : null}
          placeholder="Vypnutá" onClick={() => setField('reminder')} />
        <ValueRow label="Zapisování" value={TYPE_LABEL[v.type]} onClick={() => setField('type')} />
      </div>
      <p className="small muted" style={{ fontWeight: 600 }}>Do série se nový návyk počítá od zítřka.</p>
      {props.error && <p className="error">{props.error}</p>}
      <button className="btn primary block" disabled={!v.name.trim()}
        onClick={() => props.onCreate({ name: v.name, type: v.type, target_text: v.target, trigger_text: v.trigger, reminder_time: v.reminder, priority: props.nextPriority })}>
        Vytvořit návyk
      </button>

      <FieldSheets
        field={field}
        values={v}
        onClose={() => setField(null)}
        onSave={(patch) => {
          setField(null);
          setV((s) => ({
            ...s,
            ...(patch.name !== undefined && { name: patch.name }),
            ...(patch.target_text !== undefined && { target: patch.target_text }),
            ...(patch.trigger_text !== undefined && { trigger: patch.trigger_text }),
            ...(patch.reminder_time !== undefined && { reminder: patch.reminder_time }),
            ...(patch.type !== undefined && { type: patch.type }),
          }));
        }}
      />
    </main>
  );
}
