import { useState } from 'react';
import { enablePush, pushState, type PushState } from '../../lib/push';

// Dva kroky iOS: nejdřív "Přidat na plochu", pak tlačítko, které vyvolá systémovou žádost.
export function NotificationSetup({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<PushState>(pushState());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (compact && (state === 'granted' || state === 'unsupported' || state === 'not-configured')) return null;

  const body = (
    <>
      {state === 'needs-install' && (
        <>
          <strong>Připomínky fungují jen z plochy</strong>
          <span className="small" style={{ fontWeight: 600 }}>
            V Safari klepni na Sdílet → <b>Přidat na plochu</b> a otevři RULE z ikony na ploše.
          </span>
        </>
      )}
      {state === 'default' && (
        <>
          <span style={{ fontWeight: 700 }}>Lazy ti připomene návyky v čase, který si u nich nastavíš.</span>
          <button
            className="btn sun small"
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
          <span className="small" style={{ fontWeight: 600 }}>Zapneš je v Nastavení iPhonu → Oznámení → RULE. Aplikace funguje i bez nich.</span>
        </>
      )}
      {!compact && state === 'granted' && <span style={{ fontWeight: 700 }}>Připomínky jsou zapnuté. Lazy se ozve v nastavených časech.</span>}
      {!compact && state === 'unsupported' && <span className="muted" style={{ fontWeight: 600 }}>Tenhle prohlížeč připomínky neumí.</span>}
      {!compact && state === 'not-configured' && <span className="muted" style={{ fontWeight: 600 }}>Připomínky nejsou v téhle verzi aplikace nastavené.</span>}
      {error && <span className="error small">{error}</span>}
    </>
  );

  return compact ? <section className="banner">{body}</section> : <section className="stack-tight">{body}</section>;
}
