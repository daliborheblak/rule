import { supabase } from './supabase';
import type { Mood } from '../features/lazy/Lazy';

export type HabitType = 'check' | 'check_note' | 'quantity';
export type HabitState = 'planned' | 'learning' | 'stable' | 'mastered' | 'paused' | 'archived';

export interface LogEntry {
  done: boolean;
  note: string | null;
}

export interface TodayHabit {
  id: string;
  name: string;
  type: HabitType;
  state: HabitState;
  trigger_text: string | null;
  reminder_time: string | null;
  counts_today: boolean;
  logs: Record<string, LogEntry>; // klíč = local_date (YYYY-MM-DD)
}

export type DayStatus = 'done' | 'frozen' | 'missed' | 'skipped';

export interface Today {
  local_date: string;
  editable_from: string;
  streak: { current: number; longest: number; freezes: number; last_closed_date: string };
  today: { active_count: number; done_count: number; required_count: number; met: boolean };
  lazy: { event: string; mood: Mood; text: string } | null;
  path: { date: string; status: DayStatus }[];
  habits: TodayHabit[];
}

export interface Habit {
  id: string;
  name: string;
  type: HabitType;
  state: HabitState;
  trigger_text: string | null;
  reminder_time: string | null;
  priority: number;
  started_on: string | null;
}

export interface Profile {
  timezone: string;
  day_start_hour: number;
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(translate(res.error.message));
  return res.data;
}

function translate(msg: string): string {
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Nepodařilo se spojit se serverem. Zkus to znovu.';
  return msg;
}

export async function getToday(): Promise<Today> {
  return check(await supabase.rpc('get_today')) as Today;
}

// Idempotentní zápis: klíč (habit_id, local_date), novější logged_at vyhrává na serveru.
export async function saveLog(habitId: string, localDate: string, done: boolean, note: string | null) {
  check(
    await supabase.from('habit_log').upsert(
      { habit_id: habitId, local_date: localDate, done, note, logged_at: new Date().toISOString() },
      { onConflict: 'habit_id,local_date' },
    ),
  );
}

export async function listHabits(): Promise<Habit[]> {
  return check(
    await supabase
      .from('habit')
      .select('id, name, type, state, trigger_text, reminder_time, priority, started_on')
      .order('priority')
      .order('created_at'),
  ) as Habit[];
}

export type HabitInput = Pick<Habit, 'name' | 'type' | 'trigger_text' | 'reminder_time' | 'priority'>;

export async function createHabit(input: HabitInput) {
  check(await supabase.from('habit').insert(input));
}

export async function updateHabit(id: string, patch: Partial<HabitInput & { state: HabitState }>) {
  check(await supabase.from('habit').update(patch).eq('id', id));
}

export async function getProfile(): Promise<Profile> {
  return check(await supabase.from('profile').select('timezone, day_start_hour').single()) as Profile;
}

export async function updateProfile(patch: Partial<Profile>) {
  const { data } = await supabase.auth.getUser();
  check(await supabase.from('profile').update(patch).eq('user_id', data.user!.id));
}

export async function getEveningTime(): Promise<string> {
  const row = check(await supabase.from('settings').select('evening_summary_time').single()) as { evening_summary_time: string };
  return row.evening_summary_time.slice(0, 5);
}

export async function setEveningTime(time: string) {
  const { data } = await supabase.auth.getUser();
  check(await supabase.from('settings').update({ evening_summary_time: time }).eq('user_id', data.user!.id));
}
