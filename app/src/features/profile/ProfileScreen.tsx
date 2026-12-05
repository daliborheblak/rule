import { useEffect, useMemo, useState } from 'react';
import { getEveningTime, getProfile, resetMyData, setEveningTime, updateProfile, type Profile } from '../../lib/api';
import { pushState, type PushState } from '../../lib/push';
import { supabase } from '../../lib/supabase';
import { getTheme, setTheme, type ThemeChoice } from '../../lib/theme';
import { NotificationSetup } from '../notifications/NotificationSetup';
import { EVENING_PRESETS, OptionSheet, Sheet, TimeSheet, ValueRow } from '../../ui/Sheet';

const CITY_CS: Record<string, string> = {
  'Europe/Prague': 'Praha', 'Europe/Bratislava': 'Bratislava', 'Europe/Vienna': 'Vídeň', 'Europe/Berlin': 'Berlín',
  'Europe/London': 'Londýn', 'Europe/Paris': 'Paříž', 'Europe/Rome': 'Řím', 'Europe/Madrid': 'Madrid', 'Europe/Warsaw': 'Varšava',
  'Europe/Budapest': 'Budapešť', 'Europe/Athens': 'Atény', 'Europe/Lisbon': 'Lisabon', 'America/New_York': 'New York',
  'America/Los_Angeles': 'Los Angeles', 'Asia/Tokyo': 'Tokio', 'Asia/Dubai': 'Dubaj', 'Asia/Bangkok': 'Bangkok',
};
const cityOf = (tz: string) => CITY_CS[tz] ?? tz.split('/').pop()!.replace(/_/g, ' ');

const PUSH_LABEL: Record<PushState, { text: string; cls: string }> = {
  granted: { text: 'Zapnuté', cls: 'c-leaf' },
  default: { text: 'Vypnuté', cls: 'c-sun' },
  denied: { text: 'Zakázané', cls: 'c-coral' },
  'needs-install': { text: 'Jen z plochy', cls: 'c-sun' },
  unsupported: { text: 'Nepodporované', cls: '' },
  'not-configured': { text: 'Nenastavené', cls: '' },
};

type SheetKind = 'tz' | 'day' | 'evening' | 'push' | 'theme' | 'reset' | null;

const THEME_LABEL: Record<ThemeChoice, string> = { light: 'Světlý', dark: 'Tmavý', system: 'Podle telefonu' };

export function ProfileScreen() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState('');
  const [evening, setEvening] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [push, setPush] = useState<PushState>(pushState());
  const [theme, setThemeState] = useState<ThemeChoice>(getTheme());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getProfile().then(setProfile).catch((e) => setError(e.message));
    getEveningTime().then(setEvening).catch(() => undefined);
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ''));
  }, []);

  const zones = useMemo(() => {
    const all = (Intl.supportedValuesOf?.('timeZone') ?? []) as string[];
    const top = Object.keys(CITY_CS);
    return [...top, ...all.filter((z) => !top.includes(z))].map((z) => ({ value: z, label: cityOf(z), sub: z }));
  }, []);

  async function saveProfile(patch: Partial<Profile>) {
    setSheet(null);
    try {
      await updateProfile(patch);
      setProfile((p) => p && { ...p, ...patch });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main className="screen">
      <div className="row" style={{ gap: 14 }}>
        <div className="h" aria-hidden="true"
          style={{ width: 60, height: 60, borderRadius: '50%', background: 'var(--coral-soft)', border: '2px solid var(--outline)', boxShadow: 'var(--shadow)', display: 'grid', placeItems: 'center', fontSize: 28, fontWeight: 800 }}>
          {(email[0] ?? '?').toUpperCase()}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 className="title" style={{ fontSize: 30 }}>Profil</h1>
          <div className="small muted" style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>{email}</div>
        </div>
      </div>

      <section>
        <h2 className="group-title">Den</h2>
        <div className="card rows">
          <ValueRow label="Časové pásmo" value={profile ? cityOf(profile.timezone) : '…'} onClick={() => setSheet('tz')} />
          <ValueRow label="Nový den začíná v" value={profile ? <span className="chip sm c-sky">{profile.day_start_hour}:00</span> : '…'}
            onClick={() => setSheet('day')} />
        </div>
      </section>

      <section>
        <h2 className="group-title">Připomínky</h2>
        <div className="card rows">
          <ValueRow label="Na tomhle telefonu" value={<span className={`chip sm ${PUSH_LABEL[push].cls}`}>{PUSH_LABEL[push].text}</span>}
            onClick={() => setSheet('push')} />
          <ValueRow label="Večerní upozornění" value={evening ? <span className="chip sm c-sun">{evening.replace(/^0(\d):/, '$1:')}</span> : '…'}
            onClick={() => setSheet('evening')} />
        </div>
      </section>

      <section>
        <h2 className="group-title">Vzhled</h2>
        <div className="card rows">
          <ValueRow label="Motiv" value={THEME_LABEL[theme]} onClick={() => setSheet('theme')} />
        </div>
      </section>

      <section>
        <h2 className="group-title">Účet</h2>
        <div className="card rows">
          <ValueRow label="Odhlásit se" chevron={false} onClick={() => supabase.auth.signOut()} />
        </div>
      </section>

      {error && <p className="error">{error}</p>}

      <button className="btn danger dashed danger-zone" onClick={() => setSheet('reset')}>
        Začít znovu…
      </button>

      {sheet === 'tz' && profile && (
        <OptionSheet title="Časové pásmo" hint="Podle něj se počítá, kdy začíná nový den." value={profile.timezone} options={zones} searchable
          onClose={() => setSheet(null)} onPick={(tz) => saveProfile({ timezone: tz })} />
      )}
      {sheet === 'day' && profile && (
        <OptionSheet title="Nový den začíná v" hint={profile.day_start_hour > 0 ? `Odškrtnutí po půlnoci se do ${profile.day_start_hour}:00 počítá ke včerejšku.` : "Den končí o půlnoci."} value={profile.day_start_hour} grid
          options={[0, 1, 2, 3, 4, 5, 6].map((h) => ({ value: h, label: `${h}:00` }))}
          onClose={() => setSheet(null)} onPick={(h) => saveProfile({ day_start_hour: h })} />
      )}
      {sheet === 'evening' && evening && (
        <TimeSheet title="Večerní upozornění" hint="Lazy připomene jen nezapsané návyky." value={evening} presets={EVENING_PRESETS}
          onClose={() => setSheet(null)}
          onSave={async (t) => {
            setSheet(null);
            if (!t) return;
            try {
              await setEveningTime(t);
              setEvening(t);
            } catch (e) {
              setError((e as Error).message);
            }
          }} />
      )}
      {sheet === 'push' && (
        <Sheet title="Připomínky" onClose={() => { setPush(pushState()); setSheet(null); }}>
          <NotificationSetup />
        </Sheet>
      )}
      {sheet === 'theme' && (
        <OptionSheet title="Motiv" hint="Platí pro tohle zařízení." value={theme}
          options={(['light', 'dark', 'system'] as ThemeChoice[]).map((v) => ({ value: v, label: THEME_LABEL[v] }))}
          onClose={() => setSheet(null)}
          onPick={(v) => { setTheme(v); setThemeState(v); setSheet(null); }} />
      )}
      {sheet === 'reset' &&<ResetSheet onClose={() => setSheet(null)} />}
    </main>
  );
}

// Začít znovu: smaže návyky, záznamy i sérii natrvalo; vlastní návyky zůstanou v zásobníku nápadů.
function ResetSheet({ onClose }: { onClose: () => void }) {
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet title="Začít znovu" onClose={onClose}>
      <p style={{ fontWeight: 600 }}>
        Natrvalo smaže všechny návyky, odškrtnutí, poznámky a odznaky. Série, level i zmrazení se vrátí na začátek. Vrátit to nejde.
        Tvoje vlastní návyky se uloží do Mých nápadů. Profil, motiv a nastavení připomínek zůstanou.
      </p>
      <label className="stack-tight">
        <span style={{ fontWeight: 800 }}>Pro potvrzení napiš SMAZAT</span>
        <input className="input" value={word} onChange={(e) => setWord(e.target.value)} autoCapitalize="characters" autoComplete="off" />
      </label>
      {error && <p className="error small">{error}</p>}
      <div className="row" style={{ gap: 12 }}>
        <button className="btn ghost" style={{ flex: 1 }} onClick={onClose}>
          Zrušit
        </button>
        <button className="btn danger" style={{ flex: 1 }} disabled={word.trim().toUpperCase() !== 'SMAZAT' || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await resetMyData();
              location.reload();
            } catch (e) {
              setError((e as Error).message);
              setBusy(false);
            }
          }}>
          Smazat vše
        </button>
      </div>
    </Sheet>
  );
}
