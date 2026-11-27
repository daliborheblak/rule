import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';

// Přihlášení jednorázovým kódem: odkaz z e-mailu by se na iPhonu otevřel v Safari,
// ne v aplikaci na ploše (ta má oddělené úložiště).
export function Login() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false }, // registrace je uzavřená
    });
    setBusy(false);
    if (error) setError('Kód se nepodařilo poslat. Zkontroluj e-mail, nebo to zkus za chvíli.');
    else setStep('code');
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setError('Kód nesedí nebo vypršel.');
  }

  return (
    <main className="screen login">
      <h1>RULE</h1>
      <p className="muted">Návyky po malých krocích.</p>
      {step === 'email' ? (
        <form onSubmit={sendCode} className="stack">
          <label>
            E-mail
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? 'Posílám…' : 'Poslat kód'}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="stack">
          <p>Kód jsme poslali na {email}.</p>
          <label>
            Kód z e-mailu
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? 'Ověřuji…' : 'Přihlásit'}
          </button>
          <button type="button" className="link" onClick={() => setStep('email')}>
            Jiný e-mail
          </button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  );
}
