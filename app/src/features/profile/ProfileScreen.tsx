import { useEffect, useState } from 'react';
import { getEveningTime, getProfile, setEveningTime, updateProfile, type Profile } from '../../lib/api';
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
      <button onClick={() => supabase.auth.signOut()}>Odhlásit</button>
    </main>
  );
}
