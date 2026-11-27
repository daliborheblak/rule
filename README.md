# RULE – habit tracker

Osobní PWA pro postupné zavádění návyků s lenochodem Lazy jako avatarem. Běží na https://daliborheblak.github.io/rule/. Podklady v [docs/](docs/), pravidla pro vývoj v [CLAUDE.md](CLAUDE.md).

## Struktura

| Složka | Obsah |
| --- | --- |
| `app/` | PWA (Vite + React + TypeScript), service worker v `app/public/sw.js` |
| `supabase/migrations/` | schéma, pravidla dne a série (PL/pgSQL), RLS, pg_cron |
| `supabase/tests/` | testy migrací v PGlite (`npm run test:db`, bez Dockeru) |
| `scripts/` | generátor dočasných ikon |
| `.github/workflows/` | nasazení na GitHub Pages |

## Zprovoznění (jednorázově)

### 1. Supabase

1. Založ projekt na supabase.com (region EU).
2. **Database → Extensions:** zapni `pg_cron`.
3. Nahraj migrace – buď přes CLI:
   ```
   npx supabase init        # jen vytvoří config.toml, migrace nechá
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
   nebo vlož soubory ze `supabase/migrations/` postupně do **SQL Editoru**.
4. **Authentication → Sign In / Providers → Email:** zapnuto; **Allow new users to sign up: vypnout**.
5. **Authentication → Users → Add user → Create new user:** tvůj e-mail (bez hesla, „Auto Confirm User“).
6. **Vlastní SMTP (nutné):** bez něj Supabase nedovolí upravit šablonu a pošle jen odkaz,
   který se na iPhonu otevře v Safari mimo aplikaci na ploše.
   - Google účet → Dvoufázové ověření zapnout → myaccount.google.com/apppasswords → vytvořit heslo aplikace.
   - **Authentication → Emails → SMTP Settings:** host `smtp.gmail.com`, port `465`,
     username a sender = Gmail adresa, password = heslo aplikace, sender name `RULE`.
7. **Authentication → Emails → Templates → Magic Link:** předmět `Kód pro přihlášení do RULE`, tělo s kódem,
   např. `<p>Tvůj kód: <b>{{ .Token }}</b></p>`.
8. **Authentication → URL Configuration → Site URL:** `https://daliborheblak.github.io/rule/`.

### 2. GitHub Pages

1. **Settings → Pages → Source:** GitHub Actions.
2. **Settings → Secrets and variables → Actions → Variables:** `VITE_SUPABASE_URL` a `VITE_SUPABASE_ANON_KEY`
   (Project Settings → API v Supabase; anon key je veřejný, data chrání RLS). Service role key sem nepatří.
3. Push do `main` spustí testy, sestavení a nasazení.

### 3. iPhone

Otevři adresu v Safari → Sdílet → **Přidat na plochu** → spusť z plochy → přihlas se kódem.

## Vývoj

```
npm install && npm --prefix app install
cp app/.env.example app/.env.local   # doplň URL a anon key
npm run dev
npm run test:db
```
