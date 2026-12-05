import { supabase } from './supabase';

const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export type PushState =
  | 'unsupported' // prohlížeč push neumí
  | 'needs-install' // iPhone: push jen v aplikaci přidané na plochu
  | 'not-configured' // chybí VAPID klíč v sestavení
  | 'default' // lze požádat o povolení
  | 'denied' // uživatel odmítl, iOS se znovu nezeptá
  | 'granted';

export function pushState(): PushState {
  if (isIos() && !isStandalone()) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (!vapidPublicKey) return 'not-configured';
  return Notification.permission as 'default' | 'denied' | 'granted';
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function save(sub: PushSubscription) {
  const json = sub.toJSON();
  const { error } = await supabase.from('push_subscription').upsert(
    {
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh ?? '',
      auth: json.keys?.auth ?? '',
      user_agent: navigator.userAgent.slice(0, 200),
    },
    { onConflict: 'endpoint' },
  );
  if (error) throw new Error('Připomínky se nepodařilo zapnout. Zkus to znovu.');
}

// Musí běžet přímo po klepnutí na tlačítko (iOS jinak žádost nezobrazí).
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission as PushState;
  const reg = await navigator.serviceWorker.ready;
  let sub: PushSubscription;
  try {
    sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey!) }));
  } catch {
    // chyba prohlížeče je anglicky a technicky (např. „push service error“)
    throw new Error('Telefon teď připomínky nezapnul. Zkus to znovu za chvíli.');
  }
  await save(sub);
  return 'granted';
}

// Při každém otevření: odběr se mohl obnovit, server ho mohl smazat (410).
export async function syncPush() {
  if (pushState() !== 'granted') return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) await save(sub);
  else await enablePush();
}

// Odznak na ikoně: počet dnes nesplněných návyků.
export function setIconBadge(count: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  if (!nav.setAppBadge) return;
  (count > 0 ? nav.setAppBadge(count) : nav.clearAppBadge?.())?.catch(() => undefined);
}
