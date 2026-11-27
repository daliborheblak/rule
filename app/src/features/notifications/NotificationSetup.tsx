import { useState } from 'react';
import { enablePush, pushState, type PushState } from '../../lib/push';

// Dva kroky iOS: nejdřív "Přidat na plochu", pak tlačítko, které vyvolá systémovou žádost.
export function NotificationSetup({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<PushState>(pushState());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (compact && (state === 'granted' || state === 'unsupported' || state === 'not-configured')) return null;

  return (
    <section className={compact ? 'banner stack-tight' : 'stack-tight'}>
      {state === 'needs-install' && (
        <>
          <strong>Připomínky fungují jen z plochy</strong>
          <span className="small">
            V Safari klepni na Sdílet <span aria-hidden>⬆︎</span> → <b>Přidat na plochu</b> a otevři RULE z ikony na ploše.
          </span>
        </>
      )}
      {state === 'default' && (
        <>
          <span className="small">Lazy ti připomene návyky v čase, který si u nich nastavíš.</span>
          <button
            className="primary small-btn"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                setState(await enablePush());
              } catch (e) {
                setError((e as Error).message);
              }
              setBusy(false);
            }}
          >
            Zapnout připomínky
          </button>
        </>
      )}
      {state === 'denied' && (
        <>
          <strong>Připomínky jsou vypnuté</strong>
          <span className="small">
            Zapneš je v Nastavení iPhonu → Oznámení → RULE. Aplikace funguje i bez nich.
          </span>
        </>
      )}
      {!compact && state === 'granted' && <span className="small">Připomínky jsou zapnuté.</span>}
      {!compact && state === 'unsupported' && <span className="small muted">Tenhle prohlížeč notifikace neumí.</span>}
      {!compact && state === 'not-configured' && <span className="small muted">Notifikace zatím nejsou nastavené na serveru.</span>}
      {error && <span className="error small">{error}</span>}
    </section>
  );
}
