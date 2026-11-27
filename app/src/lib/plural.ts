// České skloňování podle čísla: 1 den, 2–4 dny, 0 a 5+ dní.
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  const word = abs === 1 ? one : abs >= 2 && abs <= 4 ? few : many;
  return `${n} ${word}`;
}

export const days = (n: number) => plural(n, 'den', 'dny', 'dní');
export const habits = (n: number) => plural(n, 'návyk', 'návyky', 'návyků');
