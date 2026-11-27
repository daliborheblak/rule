// Offline fronta odškrtnutí (IndexedDB) a poslední známý stav obrazovky Dnes.
// iPhone neumí synchronizaci na pozadí: fronta se odešle při dalším otevření aplikace
// nebo když se vrátí připojení. Zápis je idempotentní (návyk + den) a server
// ponechá novější logged_at, takže opakované odeslání nic nezdvojí.
import type { Today } from './api';

export interface QueuedLog {
  habit_id: string;
  local_date: string;
  done: boolean;
  note: string | null;
  logged_at: string;
}

const DB = 'rule';
const STORE = 'log-queue';
const TODAY_KEY = 'rule.lastToday';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const key = (l: { habit_id: string; local_date: string }) => `${l.habit_id}|${l.local_date}`;

// pro stejný návyk a den platí poslední klepnutí
export const enqueue = (l: QueuedLog) => tx('readwrite', (s) => s.put(l, key(l)));
export const queued = () => tx<QueuedLog[]>('readonly', (s) => s.getAll() as IDBRequest<QueuedLog[]>);
export const dequeue = (l: QueuedLog) => tx('readwrite', (s) => s.delete(key(l)));

export function isNetworkError(e: unknown) {
  const msg = (e as Error)?.message ?? String(e);
  return !navigator.onLine || /fetch|network|Load failed|spojit se serverem/i.test(msg);
}

// Odešle frontu; vrátí chyby, kvůli kterým server zápis odmítl (např. den už nejde upravit).
export async function flushQueue(send: (l: QueuedLog) => Promise<void>): Promise<string[]> {
  let items: QueuedLog[];
  try {
    items = await queued();
  } catch {
    return [];
  }
  const rejected: string[] = [];
  for (const l of items.sort((a, b) => a.logged_at.localeCompare(b.logged_at))) {
    try {
      await send(l);
      await dequeue(l);
    } catch (e) {
      if (isNetworkError(e)) break; // pořád offline, zkusí se příště
      rejected.push((e as Error).message);
      await dequeue(l);
    }
  }
  return rejected;
}

export function rememberToday(t: Today) {
  try {
    localStorage.setItem(TODAY_KEY, JSON.stringify({ at: new Date().toISOString(), data: t }));
  } catch {
    /* úložiště nedostupné – nevadí */
  }
}

export function lastToday(): { at: string; data: Today } | null {
  try {
    const raw = localStorage.getItem(TODAY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Doplní do uloženého stavu odškrtnutí, která čekají ve frontě.
export function applyQueued(t: Today, items: QueuedLog[]): Today {
  return {
    ...t,
    habits: t.habits.map((h) => {
      const mine = items.filter((i) => i.habit_id === h.id);
      if (!mine.length) return h;
      const logs = { ...h.logs };
      for (const i of mine) logs[i.local_date] = { done: i.done, note: i.note };
      return { ...h, logs };
    }),
  };
}
