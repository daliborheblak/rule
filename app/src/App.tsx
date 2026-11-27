import { useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { configMissing, supabase } from './lib/supabase';
import { syncPush } from './lib/push';
import { Login } from './features/auth/Login';
import { TodayScreen } from './features/today/TodayScreen';
import { HabitsScreen } from './features/habits/HabitsScreen';
import { ProfileScreen } from './features/profile/ProfileScreen';
import { StatsScreen } from './features/stats/StatsScreen';
import { IconChart, IconList, IconSun, IconUser } from './ui/icons';

type Tab = 'today' | 'habits' | 'stats' | 'profile';

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('today');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // obnovit odběr notifikací po přihlášení (mohl se změnit nebo ho server smazal)
  useEffect(() => {
    if (session) syncPush().catch(() => undefined);
  }, [session]);

  if (configMissing) {
    return (
      <main className="screen">
        <p className="error">Chybí nastavení VITE_SUPABASE_URL a VITE_SUPABASE_ANON_KEY (viz app/.env.example).</p>
      </main>
    );
  }
  if (session === undefined) return <main className="screen muted">Načítám…</main>;
  if (!session) return <Login />;

  return (
    <div className="app">
      {tab === 'today' && <TodayScreen onOpenHabits={() => setTab('habits')} />}
      {tab === 'habits' && <HabitsScreen />}
      {tab === 'stats' && <StatsScreen />}
      {tab === 'profile' && <ProfileScreen />}
      <nav className="tabbar" aria-label="Hlavní navigace">
        <TabButton current={tab} value="today" onSelect={setTab} label="Dnes" icon={<IconSun />} />
        <TabButton current={tab} value="habits" onSelect={setTab} label="Návyky" icon={<IconList />} />
        <TabButton current={tab} value="stats" onSelect={setTab} label="Statistiky" icon={<IconChart />} />
        <TabButton current={tab} value="profile" onSelect={setTab} label="Profil" icon={<IconUser />} />
      </nav>
    </div>
  );
}

function TabButton(props: { current: Tab; value: Tab; label: string; icon: ReactNode; onSelect: (t: Tab) => void }) {
  const active = props.current === props.value;
  return (
    <button className={active ? 'tab active' : 'tab'} aria-current={active ? 'page' : undefined}
      onClick={() => { props.onSelect(props.value); window.scrollTo(0, 0); }}>
      <span className="ti">{props.icon}</span>
      {props.label}
    </button>
  );
}
