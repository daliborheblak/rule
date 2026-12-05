import { supabase } from './supabase';
import type { Mood } from '../features/lazy/Lazy';
import { habits as habitsWord } from './plural';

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
  target_text: string | null;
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
  onboarding_needed?: boolean;
  level?: number;
  milestones?: { badge: { name: string; threshold: number } | null; unlock_on: string | null };
  check_in?: CheckIn | null;
  choice?: NextChoice | null;
  path: { date: string; status: DayStatus }[];
  habits: TodayHabit[];
}

export interface CheckIn {
  id: string;
  kind: 'ready' | 'shrink' | 'swap';
  mood: Mood;
  text: string;
  habit: { id: string; name: string; target_text: string | null };
  suggestion: string | null;
}

// položka nabídky / volby: knihovna, nápad ze zásobníku, nebo vlastní
export type ChoiceItem =
  | { library_habit_id: string; target_text?: string; trigger_text?: string; reminder_time?: string }
  | { idea_id: string; target_text?: string; trigger_text?: string; reminder_time?: string }
  | { name: string; type?: HabitType; target_text?: string; trigger_text?: string; reminder_time?: string };

export interface Offer {
  library_habit_id?: string;
  idea_id?: string;
  name: string;
  target_text: string | null;
  category: string;
  research_note?: string;
  evidence?: string;
  source_text?: string | null;
  source_url?: string | null;
}

export interface NextChoice {
  id: string;
  kind: 'unlock' | 'swap';
  mood: Mood;
  text: string;
  chosen: ChoiceItem | null;
  planned_unlock_on: string | null;
  offers: Offer[];
}

export interface LibraryHabit {
  id: string;
  sort: number;
  category: string;
  name: string;
  start_version: string;
  tiny_version: string | null;
  default_type: HabitType;
  research_note: string;
  evidence: string;
  source_text: string | null;
  source_url: string | null;
}

export interface HabitIdea {
  id: string;
  name: string;
  type: HabitType;
  target_text: string | null;
  trigger_text: string | null;
}

export interface Habit {
  id: string;
  name: string;
  type: HabitType;
  state: HabitState;
  target_text: string | null;
  shrunk_from: string | null;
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
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Nepodařilo se spojit se serverem. Zkus to znovu.';
  if (/JWT expired|invalid JWT|Nepřihlášen/i.test(msg)) return 'Přihlášení vypršelo. Přihlas se znovu.';
  if (/violates check constraint|value too long/i.test(msg)) return 'Některý údaj chybí nebo je moc dlouhý. Oprav ho a zkus to znovu.';
  if (/row-level security|permission denied/i.test(msg)) return 'Tohle se nepodařilo uložit. Načti aplikaci znovu a zkus to ještě jednou.';
  // texty chyb z databázových funkcí (migrace jsou nasazené, proto se hladí až tady)
  const start = msg.match(/Počet návyků na start musí být mezi 1 a (\d+)/);
  if (start) return `Na začátek můžeš vybrat 1 až ${habitsWord(Number(start[1]))}.`;
  if (/^Návyky už máš/.test(msg)) return 'Návyky už máš. Pro nový začátek použij v Profilu Začít znovu.';
  if (/Check-in už je zodpovězený/.test(msg)) return 'Na tuhle otázku už máš odpověď.';
  if (/Návyk v knihovně neexistuje/.test(msg)) return 'Tenhle návyk už v knihovně není.';
  if (/Nápad v zásobníku neexistuje/.test(msg)) return 'Tenhle nápad už mezi tvými nápady není.';
  if (/^Návyk neexistuje/.test(msg)) return 'Tenhle návyk už neexistuje.';
  if (/Neplatná odpověď/.test(msg)) return 'Tuhle odpověď teď nejde použít.';
  if (/Chybí hlášky pro událost/.test(msg)) return 'Lazy teď nemá co říct. Zkus to později.';
  if (/Klíč záznamu nelze měnit/.test(msg)) return 'Tenhle záznam nejde přesunout na jiný den.';
  return msg;
}

export async function getToday(): Promise<Today> {
  return check(await supabase.rpc('get_today')) as Today;
}

// Idempotentní zápis: klíč (habit_id, local_date), novější logged_at vyhrává na serveru.
// loggedAt = čas klepnutí (u offline fronty dřívější než odeslání)
export async function saveLog(habitId: string, localDate: string, done: boolean, note: string | null, loggedAt = new Date().toISOString()) {
  check(
    await supabase.from('habit_log').upsert(
      { habit_id: habitId, local_date: localDate, done, note, logged_at: loggedAt },
      { onConflict: 'habit_id,local_date' },
    ),
  );
}

export async function listHabits(): Promise<Habit[]> {
  return check(
    await supabase
      .from('habit')
      .select('id, name, type, state, target_text, shrunk_from, trigger_text, reminder_time, priority, started_on')
      .order('priority')
      .order('created_at'),
  ) as Habit[];
}

export type HabitInput = Pick<Habit, 'name' | 'type' | 'target_text' | 'trigger_text' | 'reminder_time' | 'priority'>;

export async function createHabit(input: HabitInput) {
  check(await supabase.from('habit').insert(input));
}

// Stav návyku mění jen serverová funkce (hlídá povolené přechody), ostatní pole přímo.
export async function updateHabit(id: string, patch: Partial<HabitInput & { state: HabitState }>) {
  const { state, ...fields } = patch;
  if (Object.keys(fields).length) check(await supabase.from('habit').update(fields).eq('id', id));
  if (state) check(await supabase.rpc('set_habit_state', { p_habit: id, p_state: state }));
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

// Náhodná hláška Lazyho k události, kterou vybírá klient (bez proměnných, např. „extra_habit“).
export async function getLazyLine(event: string): Promise<{ mood: Mood; text: string } | null> {
  const rows = check(await supabase.from('lazy_message').select('mood, text').eq('event', event)) as { mood: Mood; text: string }[];
  return rows.length ? rows[Math.floor(Math.random() * rows.length)] : null;
}

// --- Fáze 3: knihovna, onboarding, postup ---------------------------------

export async function getLibrary(): Promise<LibraryHabit[]> {
  return check(await supabase.from('library_habit').select('*').order('sort')) as LibraryHabit[];
}

export async function listIdeas(): Promise<HabitIdea[]> {
  return check(await supabase.from('habit_idea').select('id, name, type, target_text, trigger_text').order('created_at')) as HabitIdea[];
}

export async function addIdea(idea: Omit<HabitIdea, 'id'>) {
  check(await supabase.from('habit_idea').insert(idea));
}

export async function deleteIdea(id: string) {
  check(await supabase.from('habit_idea').delete().eq('id', id));
}

export async function startOnboarding(items: ChoiceItem[], startCount: number) {
  check(await supabase.rpc('start_onboarding', { p_items: items, p_start: startCount }));
}

export async function chooseNext(choiceId: string, item: ChoiceItem) {
  check(await supabase.rpc('choose_next', { p_choice: choiceId, p_item: item }));
}

// Vybraný další návyk přidat hned (začne zítra), ne až v den odemčení.
export async function startChoiceNow(choiceId: string) {
  check(await supabase.rpc('start_choice_now', { p_choice: choiceId }));
}

export async function answerCheckIn(id: string, answer: 'yes' | 'not_yet' | 'shrink' | 'swap' | 'keep', text?: string) {
  check(await supabase.rpc('answer_check_in', { p_id: id, p_answer: answer, p_text: text ?? null }));
}

export async function shrinkHabit(id: string, text: string) {
  check(await supabase.rpc('shrink_habit', { p_habit: id, p_text: text }));
}

export async function resetMyData() {
  check(await supabase.rpc('reset_my_data'));
}

export interface HabitStat {
  habit_id: string;
  active_days: number;
  done_days: number;
  window_days: number;
}

export async function getHabitStats(): Promise<HabitStat[]> {
  return check(await supabase.rpc('get_habit_stats')) as HabitStat[];
}

// --- Fáze 4: statistiky a odznaky ------------------------------------

export interface Stats {
  local_date: string;
  level: number;
  calendar: { date: string; status: DayStatus; done: number; active: number }[];
  habits: { id: string; name: string; state: HabitState; weeks: { week: string; active: number; done: number }[] }[];
  notes: { date: string; habit_id: string; habit: string; note: string }[];
  badges: { code: string; name: string; kind: 'streak' | 'mastered'; threshold: number | null; earned_on: string | null }[];
}

export async function getStats(): Promise<Stats> {
  return check(await supabase.rpc('get_stats')) as Stats;
}

