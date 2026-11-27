import { useState } from 'react';
import { answerCheckIn, type CheckIn } from '../../lib/api';
import { Lazy } from '../lazy/Lazy';

// Check-in od Lazyho: připravenost na nový návyk, nebo návyk, který nejde.
// Lazy navrhuje, rozhoduje vždy uživatel.
export function CheckInCard(props: { checkIn: CheckIn; hasChoice: boolean; onChanged: () => void }) {
  const { checkIn } = props;
  const [shrinking, setShrinking] = useState(false);
  const [text, setText] = useState(checkIn.suggestion ?? checkIn.habit.target_text ?? '');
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

  return (
    <section className="card checkin" aria-label="Otázka od Lazyho">
      <div className="lazy">
        <Lazy mood={checkIn.mood} size={64} />
        <p className="bubble">{checkIn.text}</p>
      </div>

      {checkIn.kind === 'ready' && (
        <>
          {!props.hasChoice && <p className="small muted">Než odpovíš „ano“, vyber níž, který návyk přibude.</p>}
          <div className="row wrap">
            <button className="primary" disabled={busy || !props.hasChoice} onClick={() => answer('yes')}>
              Ano, přidat
            </button>
            <button disabled={busy} onClick={() => answer('not_yet')}>
              Ještě ne
            </button>
          </div>
        </>
      )}

      {checkIn.kind !== 'ready' && !shrinking && (
        <div className="row wrap">
          {checkIn.kind === 'shrink' && (
            <button className="primary" disabled={busy} onClick={() => setShrinking(true)}>
              Zmenšit
            </button>
          )}
          <button disabled={busy} onClick={() => answer('swap')}>
            Vyměnit
          </button>
          <button disabled={busy} onClick={() => answer('keep')}>
            Nechat
          </button>
        </div>
      )}

      {shrinking && (
        <form
          className="stack-tight full"
          onSubmit={(e) => {
            e.preventDefault();
            answer('shrink', text.trim());
          }}
        >
          <label className="full">
            Nový, menší cíl pro „{checkIn.habit.name}“
            <input autoFocus maxLength={160} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          {checkIn.habit.target_text && <span className="small muted">Teď: {checkIn.habit.target_text}</span>}
          <div className="row">
            <button className="primary small-btn" disabled={busy || !text.trim()}>
              Zmenšit
            </button>
            <button type="button" className="link" onClick={() => setShrinking(false)}>
              Zpět
            </button>
          </div>
        </form>
      )}
      {error && <p className="error small">{error}</p>}
    </section>
  );
}
