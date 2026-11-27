import { useEffect, useState } from 'react';
import { exportMyData, getEveningTime, getProfile, resetMyData, setEveningTime, updateProfile, type Profile } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { NotificationSetup } from '../notifications/NotificationSetup';

export function ProfileScreen() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [evening, setEvening] = useState<string | null>(null);

  useEffect(() => {
    getProfile().then(setProfile).catch((e) => setError(e.message));
    getEveningTime().then(setEvening).catch(() => undefined);
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ''));
  }, []);

  const zones = Intl.supportedValuesOf?.('timeZone') ?? [];

  async function save(patch: Partial<Profile>) {
    try {
      await updateProfile(patch);
      setProfile((p) => p && { ...p, ...patch });
      setSaved(true);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main className="screen stack">
      <h2>Profil</h2>
      <p className="muted">{email}</p>
      {profile && (
        <>
          <label>
            Časové pásmo
            <select value={profile.timezone} onChange={(e) => save({ timezone: e.target.value })}>
              {!zones.includes(profile.timezone) && <option>{profile.timezone}</option>}
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </label>
          <label>
            Nový den začíná v
            <select value={profile.day_start_hour} onChange={(e) => save({ day_start_hour: Number(e.target.value) })}>
              {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                <option key={h} value={h}>
                  {h}:00
                </option>
              ))}
            </select>
          </label>
          {saved && <p className="muted small">Uloženo.</p>}
        </>
      )}
      <h3>Připomínky</h3>
      <NotificationSetup />
      {evening && (
        <label>
          Večerní upozornění na nezapsané návyky
          <input
            type="time"
            value={evening}
            onChange={(e) => setEvening(e.target.value)}
            onBlur={async (e) => {
              if (!e.target.value) return;
              try {
                await setEveningTime(e.target.value);
                setSaved(true);
              } catch (err) {
                setError((err as Error).message);
              }
            }}
          />
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <ExportButton />
      <button onClick={() => supabase.auth.signOut()}>Odhlásit</button>
      <ResetSection />
    </main>
  );
}

// Začít znovu: smaže návyky, záznamy i sérii natrvalo; vlastní návyky zůstanou v zásobníku nápadů.
function ResetSection() {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="stack-tight danger-zone">
      <h3>Začít znovu</h3>
      {!open ? (
        <button className="danger" onClick={() => setOpen(true)}>
          Začít znovu…
        </button>
      ) : (
        <>
          <p className="small">
            Natrvalo smaže všechny návyky, odškrtnutí, poznámky, sérii a zmrazení. Vrátit to nejde. Tvoje vlastní návyky
            se uloží do zásobníku nápadů, profil a připomínky zůstanou. Pak tě provede výběr návyků od začátku.
          </p>
          <label className="full">
            Pro potvrzení napiš SMAZAT
            <input value={word} onChange={(e) => setWord(e.target.value)} autoCapitalize="characters" />
          </label>
          <div className="row">
            <button
              className="danger"
              disabled={word.trim().toUpperCase() !== 'SMAZAT' || busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await resetMyData();
                  location.reload();
                } catch (e) {
                  setError((e as Error).message);
                  setBusy(false);
                }
              }}
            >
              Smazat a začít znovu
            </button>
            <button className="link" onClick={() => setOpen(false)}>
              Zrušit
            </button>
          </div>
          {error && <p className="error small">{error}</p>}
        </>
      )}
    </section>
  );
}

// Export vlastních dat do JSON souboru.
function ExportButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const data = await exportMyData();
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `rule-export-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 10_000);
          } catch (e) {
            setError((e as Error).message);
          }
          setBusy(false);
        }}
      >
        {busy ? 'Připravuji…' : 'Stáhnout moje data (JSON)'}
      </button>
      {error && <p className="error small">{error}</p>}
    </>
  );
}
