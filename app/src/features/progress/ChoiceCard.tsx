import { useEffect, useState } from 'react';
import { chooseNext, listIdeas, startChoiceNow, type ChoiceItem, type HabitIdea, type NextChoice, type Offer } from '../../lib/api';
import { Lazy } from '../lazy/Lazy';
import { ResearchNote } from './ResearchNote';
import { ExtraHabitWarning } from './ExtraHabitWarning';
import { IconCheck, IconChevron, IconDown, IconUp } from '../../ui/icons';
import { OptionSheet, TextSheet } from '../../ui/Sheet';

const CATEGORY_CLASS: Record<string, string> = {
  Pohyb: 'c-coral', Spánek: 'c-sky', Mysl: 'c-lilac', Digitální: 'c-sun', Výživa: 'c-leaf', Osobní: 'c-sun', 'Můj nápad': 'c-leaf',
};

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });

const sameItem = (a: ChoiceItem | null, o: Offer) =>
  !!a && (('library_habit_id' in a && a.library_habit_id === o.library_habit_id) || ('idea_id' in a && a.idea_id === o.idea_id));

// Výběr dalšího návyku: 3 návrhy + nápad ze zásobníku nebo vlastní.
// U odemčení jde volbu měnit až do dne odemčení, u výměny návyk hned začíná.
// Po výběru jde karta sbalit do jednoho řádku (Dnešek ji pak ukáže až dole).
export function ChoiceCard({ choice, onChanged, collapsed = false, onCollapse }: {
  choice: NextChoice;
  onChanged: () => void;
  collapsed?: boolean;
  onCollapse?: (collapsed: boolean) => void;
}) {
  const [ideas, setIdeas] = useState<HabitIdea[]>([]);
  const [sheet, setSheet] = useState<'menu' | 'own' | 'now' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const swap = choice.kind === 'swap';

  useEffect(() => {
    listIdeas().then(setIdeas).catch(() => undefined);
  }, []);

  async function pick(item: ChoiceItem) {
    setBusy(true);
    setError(null);
    setSheet(null);
    try {
      await chooseNext(choice.id, item);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const offeredIdeas = new Set(choice.offers.map((o) => o.idea_id).filter(Boolean));
  const otherIdeas = ideas.filter((i) => !offeredIdeas.has(i.id));
  const chosen = choice.chosen;
  const chosenOther = chosen && !choice.offers.some((o) => sameItem(chosen, o))
    ? 'name' in chosen ? chosen.name : 'idea_id' in chosen ? ideas.find((i) => i.id === chosen.idea_id)?.name : undefined
    : undefined;
  const chosenName = chosen ? choice.offers.find((o) => sameItem(chosen, o))?.name ?? chosenOther : undefined;

  if (collapsed && chosen) {
    return (
      <section className="card qcard collapsed" aria-label={swap ? 'Vybraný náhradní návyk' : 'Vybraný další návyk'}>
        <button className="qcard-toggle" aria-expanded={false} onClick={() => onCollapse?.(false)}>
          <Lazy mood={choice.mood} size={36} />
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="small muted" style={{ fontWeight: 700 }}>
              {swap ? 'Náhradní návyk' : 'Další návyk'}
              {!swap && choice.planned_unlock_on && ` · od ${shortDate(choice.planned_unlock_on)}`}
            </span>
            <span style={{ fontWeight: 800 }}>{chosenName ?? 'Vybráno'}</span>
          </span>
          <IconDown />
        </button>
      </section>
    );
  }

  return (
    <section className="card qcard" aria-label={swap ? 'Výběr náhradního návyku' : 'Výběr dalšího návyku'}>
      <div className="lazy-q">
        <Lazy mood={choice.mood} size={52} />
        <p style={{ fontSize: 16, flex: 1 }}>{choice.text}</p>
        {chosen && onCollapse && (
          <button className="icon-btn plain" aria-label="Sbalit a přesunout dolů" aria-expanded onClick={() => onCollapse(true)}>
            <IconUp />
          </button>
        )}
      </div>

      <ul className="offer-list">
        {choice.offers.map((o) => {
          const on = sameItem(chosen, o);
          return (
            <li key={o.library_habit_id ?? o.idea_id} className={on ? 'offer on' : 'offer'}>
              <button className="offer-main" aria-pressed={on} disabled={busy}
                onClick={() => pick(o.library_habit_id ? { library_habit_id: o.library_habit_id } : { idea_id: o.idea_id! })}>
                <span className="box">{on && <IconCheck size={16} stroke={3.2} />}</span>
                <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 16, fontWeight: 800 }}>{o.name}</span>
                  {o.target_text && <span className="habit-sub">{o.target_text}</span>}
                  <span><span className={`chip sm ${CATEGORY_CLASS[o.category] ?? ''}`}>{o.category}</span></span>
                </span>
              </button>
              <ResearchNote note={o.research_note} evidence={o.evidence} sourceText={o.source_text} sourceUrl={o.source_url} />
            </li>
          );
        })}
      </ul>

      {chosenOther && (
        <p className="small" style={{ fontWeight: 700 }}>
          Vybráno: <strong>{chosenOther}</strong>
        </p>
      )}
      <button className="soft-row" disabled={busy} onClick={() => setSheet('menu')}>
        Vlastní nebo z mých nápadů <IconChevron />
      </button>
      {!swap && chosen && (
        <>
          <p className="small muted" style={{ fontWeight: 600 }}>Volbu můžeš změnit až do odemčení.</p>
          <button className="btn ghost block" disabled={busy} onClick={() => setSheet('now')}>
            Přidat hned{chosenName ? `: ${chosenName}` : ''}
          </button>
        </>
      )}
      {swap && <p className="small muted" style={{ fontWeight: 600 }}>Vybraný návyk začne zítra místo toho, který nešel.</p>}
      {error && <p className="error small">{error}</p>}

      {sheet === 'now' && (
        <ExtraHabitWarning
          short
          busy={busy}
          confirmLabel="Přidat hned"
          onCancel={() => setSheet(null)}
          onConfirm={async () => {
            setBusy(true);
            setError(null);
            try {
              await startChoiceNow(choice.id);
              setSheet(null);
              onChanged();
            } catch (e) {
              setSheet(null);
              setError((e as Error).message);
            }
            setBusy(false);
          }}
        />
      )}
      {sheet === 'menu' && (
        <OptionSheet
          title="Vlastní nebo z mých nápadů"
          value=""
          options={[...otherIdeas.map((i) => ({ value: i.id, label: i.name, sub: i.target_text ?? undefined })), { value: '__own', label: 'Napsat vlastní návyk…' }]}
          onClose={() => setSheet(null)}
          onPick={(v) => (v === '__own' ? setSheet('own') : pick({ idea_id: v }))}
        />
      )}
      {sheet === 'own' && (
        <TextSheet title="Vlastní návyk" value="" placeholder="Např. Čtení 10 minut" maxLength={80} required
          onClose={() => setSheet(null)} onSave={(name) => pick({ name })} />
      )}
    </section>
  );
}
