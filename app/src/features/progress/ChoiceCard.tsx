import { useEffect, useState } from 'react';
import { chooseNext, listIdeas, type ChoiceItem, type HabitIdea, type NextChoice, type Offer } from '../../lib/api';
import { Lazy } from '../lazy/Lazy';
import { ResearchNote } from './ResearchNote';

const sameItem = (a: ChoiceItem | null, o: Offer) =>
  !!a && (('library_habit_id' in a && a.library_habit_id === o.library_habit_id) || ('idea_id' in a && a.idea_id === o.idea_id));

// Výběr dalšího návyku: 3 návrhy + nápad ze zásobníku nebo vlastní.
// U odemčení jde volbu měnit až do dne odemčení, u výměny návyk hned začíná.
export function ChoiceCard({ choice, onChanged }: { choice: NextChoice; onChanged: () => void }) {
  const [ideas, setIdeas] = useState<HabitIdea[]>([]);
  const [own, setOwn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const swap = choice.kind === 'swap';

  useEffect(() => {
    listIdeas().then(setIdeas).catch(() => undefined);
  }, []);

  async function pick(item: ChoiceItem) {
    setBusy(true);
    setError(null);
    try {
      await chooseNext(choice.id, item);
      setOwn('');
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const offeredIdeas = new Set(choice.offers.map((o) => o.idea_id).filter(Boolean));
  const otherIdeas = ideas.filter((i) => !offeredIdeas.has(i.id));
  const chosen = choice.chosen;
  const chosenName =
    chosen && 'name' in chosen
      ? chosen.name
      : chosen && 'idea_id' in chosen
        ? ideas.find((i) => i.id === chosen.idea_id)?.name
        : undefined;

  return (
    <section className="card choice" aria-label={swap ? 'Výběr náhradního návyku' : 'Výběr dalšího návyku'}>
      <div className="lazy">
        <Lazy mood={choice.mood} size={64} />
        <p className="bubble">{choice.text}</p>
      </div>
      {!swap && chosen && (
        <p className="small">
          Vybráno: <strong>{chosenName ?? choice.offers.find((o) => sameItem(chosen, o))?.name ?? 'z knihovny'}</strong>. Změnit
          jde až do odemčení.
        </p>
      )}

      <ul className="plain-list">
        {choice.offers.map((o) => {
          const selected = sameItem(chosen, o);
          return (
            <li key={o.library_habit_id ?? o.idea_id} className={selected ? 'select-card selected' : 'select-card'}>
              <button
                className="select-main"
                aria-pressed={selected}
                disabled={busy}
                onClick={() => pick(o.library_habit_id ? { library_habit_id: o.library_habit_id } : { idea_id: o.idea_id! })}
              >
                <span className="select-box" aria-hidden>
                  {selected ? '✓' : ''}
                </span>
                <span>
                  <span className="habit-name">{o.name}</span>
                  <span className="muted small block">
                    {o.category}
                    {o.target_text ? ` · ${o.target_text}` : ''}
                  </span>
                </span>
              </button>
              <ResearchNote note={o.research_note} evidence={o.evidence} sourceText={o.source_text} sourceUrl={o.source_url} />
            </li>
          );
        })}
      </ul>

      <details className="research">
        <summary>Vlastní nebo ze zásobníku</summary>
        <div className="stack-tight full">
          {otherIdeas.map((i) => (
            <button key={i.id} className="list-item" disabled={busy} onClick={() => pick({ idea_id: i.id })}>
              <span>{i.name}</span>
              <span className="muted small">{i.target_text}</span>
            </button>
          ))}
          <form
            className="row full"
            onSubmit={(e) => {
              e.preventDefault();
              if (own.trim()) pick({ name: own.trim() });
            }}
          >
            <input maxLength={80} placeholder="Vlastní návyk" value={own} onChange={(e) => setOwn(e.target.value)} />
            <button className="small-btn" disabled={busy || !own.trim()}>
              Vybrat
            </button>
          </form>
        </div>
      </details>
      {swap && <p className="small muted">Vybraný návyk začne zítra místo toho, který nešel.</p>}
      {error && <p className="error small">{error}</p>}
    </section>
  );
}
