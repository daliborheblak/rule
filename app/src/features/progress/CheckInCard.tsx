import { useState } from 'react';
import { answerCheckIn, type CheckIn } from '../../lib/api';
import { Lazy } from '../lazy/Lazy';
import { TextSheet } from '../../ui/Sheet';

// Check-in od Lazyho: připravenost na nový návyk, nebo návyk, který nejde.
// Lazy navrhuje, rozhoduje vždy uživatel.
export function CheckInCard(props: { checkIn: CheckIn; hasChoice: boolean; onChanged: () => void }) {
  const { checkIn } = props;
  const [shrinking, setShrinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function answer(a: Parameters<typeof answerCheckIn>[1], t?: string) {
    setBusy(true);
    setError(null);
    try {
      await answerCheckIn(checkIn.id, a, t);
      props.onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const bg = checkIn.kind === 'ready' ? 'var(--leaf-soft)' : 'var(--coral-soft)';

  return (
    <section className="card qcard" aria-label="Otázka od Lazyho" style={{ background: bg }}>
      <div className="lazy-q">
        <Lazy mood={checkIn.mood} size={64} />
        <p>{checkIn.text}</p>
      </div>

      {checkIn.kind === 'ready' ? (
        <>
          {!props.hasChoice && <p className="small" style={{ fontWeight: 700 }}>Než odpovíš „ano“, vyber níž, který návyk přibude.</p>}
          <div className="row" style={{ gap: 10 }}>
            <button className="btn primary" style={{ flex: 1 }} disabled={busy || !props.hasChoice} onClick={() => answer('yes')}>
              Ano, přidat
            </button>
            <button className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => answer('not_yet')}>
              Ještě ne
            </button>
          </div>
        </>
      ) : (
        <div className="row wrap" style={{ gap: 10 }}>
          {checkIn.kind === 'shrink' && (
            <button className="btn sun" style={{ flex: '1 1 100%' }} disabled={busy} onClick={() => setShrinking(true)}>
              Zmenšit cíl
            </button>
          )}
          <button className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => answer('swap')}>
            Vyměnit
          </button>
          <button className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => answer('keep')}>
            Nechat tak
          </button>
        </div>
      )}
      {error && <p className="error small">{error}</p>}

      {shrinking && (
        <TextSheet
          title={`Menší cíl pro „${checkIn.habit.name}“`}
          hint={checkIn.habit.target_text ? `Teď: ${checkIn.habit.target_text}. Úspěšnost se začne počítat znovu od dneška.` : 'Úspěšnost se začne počítat znovu od dneška.'}
          value={checkIn.suggestion ?? checkIn.habit.target_text ?? ''}
          maxLength={160}
          required
          onClose={() => setShrinking(false)}
          onSave={(t) => {
            setShrinking(false);
            answer('shrink', t);
          }}
        />
      )}
    </section>
  );
}
