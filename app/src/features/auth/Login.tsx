import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { Lazy } from '../lazy/Lazy';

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
    if (error) setError('Kód se nepodařilo poslat. Zkontroluj adresu, nebo to zkus za chvíli.');
    else setStep('code');
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setError('Kód nesedí nebo už vypršel. Nový si necháš poslat přes Zpět k e-mailu.');
  }

  return (
    <main className="screen login">
      <div className="stack center" style={{ gap: 6 }}>
        <Lazy mood="sleeping" size={108} />
        <h1 className="title" style={{ fontSize: 40 }}>RULE</h1>
        <p className="muted" style={{ fontWeight: 700 }}>Návyky po malých krocích.</p>
      </div>
      <div className="card login-card">
        {step === 'email' ? (
          <form onSubmit={sendCode} className="stack">
            <label className="stack-tight">
              <span style={{ fontWeight: 800 }}>E-mail</span>
              <input className="input" type="email" inputMode="email" autoComplete="email" required value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="tvuj@email.cz" />
            </label>
            <button className="btn sun block" disabled={busy}>
              {busy ? 'Posílám…' : 'Poslat kód'}
            </button>
          </form>
        ) : (
          <form onSubmit={verify} className="stack">
            <p style={{ fontWeight: 600 }}>Kód jsme poslali na <b>{email}</b>.</p>
            <label className="stack-tight">
              <span style={{ fontWeight: 800 }}>Kód z e-mailu</span>
              <input className="input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" required value={code}
                onChange={(e) => setCode(e.target.value)} style={{ letterSpacing: '0.3em', textAlign: 'center', fontSize: 22 }} />
            </label>
            <button className="btn primary block" disabled={busy}>
              {busy ? 'Ověřuji…' : 'Přihlásit se'}
            </button>
            <button type="button" className="link" onClick={() => setStep('email')}>
              Zpět k e-mailu
            </button>
          </form>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  );
}
