// Edge Function: odešle Web Push notifikace, které právě připadají na řadu.
// Volá ji pg_cron každých 5 minut (app.invoke_notifier) s hlavičkou x-cron-secret.
// Co a komu poslat, rozhoduje databáze (claim_notifications); tady je jen šifrování a odeslání.
//
// Proměnné prostředí (Supabase → Edge Functions → Secrets, nastavuje CI):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:…)
//   SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY dodává Supabase automaticky.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const db = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

interface Due {
  subscription_id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  title: string;
  body: string;
  url: string;
  tag: string;
}

Deno.serve(async (req) => {
  // Funkce si zapíše vlastní adresu, aby ji cron našel (adresa není tajná).
  await db.rpc('register_functions_url', { p_url: `${supabaseUrl}/functions/v1` });

  const secret = req.headers.get('x-cron-secret');
  if (!secret) return new Response('registered', { status: 200 });

  const { data, error } = await db.rpc('claim_notifications', { p_secret: secret });
  if (error) return new Response(error.message, { status: 401 });

  const due = (data ?? []) as Due[];
  let sent = 0;
  let removed = 0;
  for (const n of due) {
    try {
      await webpush.sendNotification(
        { endpoint: n.endpoint, keys: { p256dh: n.p256dh, auth: n.auth } },
        JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.tag }),
        { TTL: 60 * 60, urgency: 'normal' },
      );
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        // odběr zrušený (např. odebraná ikona z plochy)
        await db.from('push_subscription').delete().eq('id', n.subscription_id);
        removed++;
      } else {
        console.error('push selhal', status, (e as Error).message);
      }
    }
  }
  return Response.json({ due: due.length, sent, removed });
});
