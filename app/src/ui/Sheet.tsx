import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { IconCheck, IconChevron } from './icons';

// Spodní panel: vyjede zespodu, zavírá se klepnutím mimo, Escape nebo tlačítkem.
export function Sheet(props: { title: string; hint?: string; onClose: () => void; children: ReactNode; aside?: ReactNode }) {
  const id = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [props]);
  const kb = useKeyboardInset();
  return (
    <div className="sheet-backdrop" style={kb.inset ? { bottom: kb.inset } : undefined}
      onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={id}
        style={kb.inset ? { maxHeight: kb.height - 12, paddingBottom: 16 } : undefined}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="sheet-head">
          <div>
            <h2 id={id} style={{ fontSize: 22 }}>
              {props.title}
            </h2>
            {props.hint && <p className="small muted" style={{ fontWeight: 600 }}>{props.hint}</p>}
          </div>
          {props.aside}
        </div>
        {props.children}
      </div>
    </div>
  );
}

// iPhone při otevřené klávesnici nezmenší stránku, jen viditelnou část (visualViewport).
// Panel přilepený ke spodku by tak zmizel pod klávesnicí; vrací, o kolik ho zvednout.
function useKeyboardInset() {
  const [state, setState] = useState({ inset: 0, height: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      // spodek panelu = spodek viditelné části (i když Safari viditelnou část posune)
      setState({ inset: inset > 80 ? inset : 0, height: Math.round(vv.height) });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return state;
}

// Řádek s hodnotou místo formulářového pole; klepnutí otevře editor.
export function ValueRow(props: { label: string; value?: ReactNode; placeholder?: string; onClick?: () => void; chevron?: boolean }) {
  const empty = props.value === undefined || props.value === null || props.value === '';
  return (
    <button type="button" className="row-btn" onClick={props.onClick}>
      <span className="row-label">{props.label}</span>
      {(!empty || props.placeholder) && (
        <span className={empty ? 'row-value empty' : 'row-value'}>{empty ? props.placeholder : props.value}</span>
      )}
      {props.chevron !== false && <IconChevron className="chev" />}
    </button>
  );
}

function SheetButtons(props: { onCancel: () => void; onSave: () => void; saveDisabled?: boolean; saveLabel?: string }) {
  return (
    <div className="row" style={{ gap: 12 }}>
      <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={props.onCancel}>
        Zrušit
      </button>
      <button type="submit" className="btn primary" style={{ flex: 1 }} disabled={props.saveDisabled} onClick={props.onSave}>
        {props.saveLabel ?? 'Uložit'}
      </button>
    </div>
  );
}

// Text: název, cíl, spouštěč…
export function TextSheet(props: {
  title: string;
  hint?: string;
  value: string;
  placeholder?: string;
  maxLength: number;
  required?: boolean;
  multiline?: boolean;
  onSave: (v: string) => void;
  onClose: () => void;
}) {
  const [v, setV] = useState(props.value);
  const save = () => {
    if (props.required && !v.trim()) return;
    props.onSave(v.trim());
  };
  return (
    <Sheet title={props.title} hint={props.hint} onClose={props.onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {props.multiline ? (
          <textarea className="input" rows={3} autoFocus maxLength={props.maxLength} placeholder={props.placeholder} value={v}
            onChange={(e) => setV(e.target.value)} aria-label={props.title} />
        ) : (
          <input className="input" autoFocus maxLength={props.maxLength} placeholder={props.placeholder} value={v}
            onChange={(e) => setV(e.target.value)} aria-label={props.title} enterKeyHint="done" />
        )}
        <SheetButtons onCancel={props.onClose} onSave={save} saveDisabled={props.required && !v.trim()} />
      </form>
    </Sheet>
  );
}

// "21:45", "21.45", "2145", "7" → "21:45" / "7:00"; neplatné → null
export function parseTime(raw: string): string | null {
  const s = raw.trim();
  const m = s.match(/^(\d{1,2})(?:[:.]?(\d{2}))?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] === undefined ? 0 : Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}
const pretty = (t: string) => t.replace(/^0(\d):/, '$1:');

// Čas: předvolby + vlastní čas napsaný z klávesnice (žádné kolečko hodin a minut).
export function TimeSheet(props: {
  title: string;
  hint?: string;
  value: string | null; // "HH:MM"
  presets: string[];
  noneLabel?: string; // např. "Bez připomínky"
  onSave: (v: string | null) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(props.value);
  const [custom, setCustom] = useState('');
  const parsed = custom ? parseTime(custom) : null;
  const bad = custom.length >= 3 && !parsed;

  return (
    <Sheet title={props.title} hint={props.hint} onClose={props.onClose}
      aside={<span className="sheet-value" aria-live="polite">{draft ? pretty(draft) : '–'}</span>}>
      <div className="picks" role="group" aria-label="Nabízené časy">
        {props.presets.map((p) => (
          <button key={p} type="button" className={draft === p && !custom ? 'pick on' : 'pick'} aria-pressed={draft === p && !custom}
            onClick={() => { setDraft(p); setCustom(''); }}>
            {pretty(p)}
          </button>
        ))}
        {props.noneLabel && (
          <button type="button" className={draft === null ? 'pick on' : 'pick'} aria-pressed={draft === null} aria-label={props.noneLabel}
            onClick={() => { setDraft(null); setCustom(''); }}>
            {props.noneLabel === 'Bez připomínky' ? 'Bez' : props.noneLabel}
          </button>
        )}
      </div>
      <label className="custom-time">
        <span>Vlastní čas</span>
        <input className="input" inputMode="numeric" maxLength={5} placeholder="21:45" value={custom}
          aria-label="Vlastní čas ve tvaru hodiny:minuty"
          onChange={(e) => {
            setCustom(e.target.value);
            const t = parseTime(e.target.value);
            if (t) setDraft(t);
          }} />
      </label>
      {bad && <p className="error small" style={{ marginTop: -8 }}>Napiš čas ve tvaru 21:45.</p>}
      <SheetButtons onCancel={props.onClose} onSave={() => props.onSave(draft)} saveDisabled={bad} />
    </Sheet>
  );
}

// Výběr z možností; volitelně s hledáním (časová pásma).
export function OptionSheet<T extends string | number>(props: {
  title: string;
  hint?: string;
  value: T;
  options: { value: T; label: string; sub?: string }[];
  grid?: boolean;
  searchable?: boolean;
  onPick: (v: T) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const all = needle ? props.options.filter((o) => `${o.label} ${o.sub ?? ''}`.toLowerCase().includes(needle)) : props.options;
    return all.slice(0, 60);
  }, [q, props.options]);
  return (
    <Sheet title={props.title} hint={props.hint} onClose={props.onClose}>
      {props.searchable && (
        <input className="input" placeholder="Hledat, např. Praha" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Hledat" />
      )}
      {props.grid ? (
        <div className={list.length === 7 ? 'picks grid7' : 'picks'} role="group" aria-label={props.title}>
          {list.map((o) => (
            <button key={String(o.value)} type="button" className={o.value === props.value ? 'pick on' : 'pick'} style={{ minWidth: 0 }}
              aria-pressed={o.value === props.value} onClick={() => props.onPick(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="option-list" role="group" aria-label={props.title}>
          {list.map((o) => (
            <button key={String(o.value)} type="button" className={o.value === props.value ? 'option on' : 'option'}
              aria-pressed={o.value === props.value} onClick={() => props.onPick(o.value)}>
              <span>
                {o.label}
                {o.sub && <span className="small muted block" style={{ fontWeight: 600 }}>{o.sub}</span>}
              </span>
              {o.value === props.value && <IconCheck size={20} />}
            </button>
          ))}
          {list.length === 0 && <p className="muted small">Nic nenalezeno.</p>}
        </div>
      )}
    </Sheet>
  );
}

export const REMINDER_PRESETS = ['06:30', '07:00', '07:30', '08:00', '12:00', '18:00', '20:00', '21:00'];
// 6 předvoleb = mřížka 3 × 2; u připomínky 8 časů + „Bez“ = 3 × 3
export const EVENING_PRESETS = ['19:30', '20:00', '20:30', '21:00', '21:30', '22:00'];
