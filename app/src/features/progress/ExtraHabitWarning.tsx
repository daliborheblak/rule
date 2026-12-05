import { useEffect, useState } from 'react';
import { getLazyLine } from '../../lib/api';
import { habits as habitsWord } from '../../lib/plural';
import { Lazy, type Mood } from '../lazy/Lazy';
import { Sheet } from '../../ui/Sheet';

// Upozornění před návykem navíc (mimo běžné odemykání). Mluví Lazy (šablony
// „Návyk navíc“ v docs/lazy-hlasky.md), pod ním krátké vysvětlení. Vychází z výzkumu:
// zautomatizování návyku trvá v průměru kolem 66 dní (Lally a kol., 2009)
// (rozpětí 18–254 dní). U víc změn najednou jsou výsledky studií smíšené, proto jen opatrně.
// Zkrácená verze (short) je pro přidání vybraného návyku dřív než v den odemčení.
export function ExtraHabitWarning(props: {
  short?: boolean;
  learning?: number;
  busy?: boolean;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [line, setLine] = useState<{ mood: Mood; text: string } | null>(null);
  useEffect(() => {
    getLazyLine('extra_habit').then(setLine).catch(() => undefined);
  }, []);

  return (
    <Sheet title={props.short ? 'Přidat hned?' : 'Návyk navíc?'} onClose={props.onCancel}>
      <div className="lazy-q">
        <Lazy mood={line?.mood ?? 'calm'} size={64} />
        <p className="lazy-say">{line?.text ?? '…'}</p>
      </div>
      {props.short ? (
        <p className="small muted" style={{ fontWeight: 600 }}>
          Začne už zítra, ne až v den odemčení. Ostatní návyky se teprve usazují, tak ten nový drž malý.
        </p>
      ) : (
        <div className="stack-tight small muted" style={{ fontWeight: 600 }}>
          {!!props.learning && <p>Teď si zvykáš na {habitsWord(props.learning)}.</p>}
          <p>
            Než se návyk zaběhne a jde sám, trvá to podle výzkumů zhruba dva měsíce. Každý nový mezitím ubírá pozornost těm, které se teprve
            usazují, a čím víc nového najednou, tím těžší je udržet všechno. Jestli máš pocit, že to zvládáš, klidně přidej, jen ať je malý.
          </p>
        </div>
      )}
      <div className="row" style={{ gap: 10 }}>
        <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={props.onCancel}>
          Radši počkám
        </button>
        <button type="button" className="btn primary" style={{ flex: 1 }} disabled={props.busy} onClick={props.onConfirm}>
          {props.confirmLabel ?? 'Přesto přidat'}
        </button>
      </div>
    </Sheet>
  );
}
