# RULE – habit tracker

Osobní PWA pro postupné zavádění návyků s lenochodem Lazy jako avatarem. Běží na https://daliborheblak.github.io/rule/. Podklady v [docs/](docs/), pravidla pro vývoj v [CLAUDE.md](CLAUDE.md).

## Struktura

| Složka | Obsah |
| --- | --- |
| `app/` | PWA (Vite + React + TypeScript), service worker v `app/public/sw.js` |
| `supabase/migrations/` | schéma, pravidla dne a série (PL/pgSQL), RLS, pg_cron |
| `supabase/functions/` | Edge Function `send-notifications` (Web Push) |
| `supabase/tests/` | testy migrací v PGlite (`npm run test:db`, bez Dockeru) |
| `scripts/` | generátor ikon, aktualizace hlášek z `docs/lazy-hlasky.md` (`npm run lazy-seed -- <razítko migrace>`) a knihovny z `docs/knihovna-navyku.md` (`npm run library-seed`) |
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
3. Push do `main` spustí testy, nasazení databáze a funkcí do Supabase, sestavení a nasazení PWA.

### 3. Automatické nasazení do Supabase a notifikace (fáze 2)

Od fáze 2 nahrává GitHub migrace i Edge Function sám, SQL Editor už není potřeba.
V repozitáři **Settings → Secrets and variables → Actions**:

| Kde | Název | Hodnota |
| --- | --- | --- |
| Secrets | `SUPABASE_ACCESS_TOKEN` | supabase.com → avatar → **Account preferences → Access Tokens → Generate new token** |
| Secrets | `SUPABASE_DB_URL` | připojení k databázi přes pooler (IPv4), viz níže |
| Variables | `SUPABASE_PROJECT_REF` | ID projektu (Project Settings → General → Project ID), např. `abcdefghijklmnopqrst`; celá adresa funguje taky |
| Secrets | `VAPID_PRIVATE_KEY` | soukromý klíč z příkazu níže |
| Variables | `VITE_VAPID_PUBLIC_KEY` | veřejný klíč z příkazu níže |
| Secrets | `VAPID_SUBJECT` | `mailto:` + tvůj e-mail (v Secrets, aby nebyl vidět ve veřejných lozích) |

**`SUPABASE_DB_URL`:** v Supabase nahoře tlačítko **Connect** → **Connection String** → Method **Session pooler** → zkopíruj URI
(`postgresql://postgres.<ID>:[YOUR-PASSWORD]@aws-...pooler.supabase.com:5432/postgres`) a místo `[YOUR-PASSWORD]`
(včetně hranatých závorek) dej heslo databáze. Přímé připojení (Direct connection) nefunguje, je jen přes IPv6,
které servery GitHubu nemají.

Klíče pro Web Push se vygenerují jednou, v PowerShellu:

```
npx web-push generate-vapid-keys
```

Soukromý klíč patří jen do GitHub Secrets, nikam jinam. Workflow ho předá do Supabase.

V Supabase musí být zapnuté rozšíření **pg_net** (Database → Extensions), workflow ho zkusí zapnout samo.

### 4. iPhone

Otevři adresu v Safari → Sdílet → **Přidat na plochu** → spusť z plochy → přihlas se kódem →
na obrazovce Dnes klepni na **Zapnout připomínky** a povol oznámení. Čas připomínky se nastavuje u každého návyku,
večerní upozornění v Profilu.

## Vývoj

```
npm install && npm --prefix app install
cp app/.env.example app/.env.local   # doplň URL a anon key
npm run dev
npm run test:db
```
