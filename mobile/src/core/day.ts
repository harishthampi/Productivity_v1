// Calendar-day helpers for Today and Plans, in device-local time.
import { CHECKIN_GRACE_MINS, isTerminal, type Task } from './tasks.ts';

export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Monday to Sunday of the week `d` is in. */
export const weekOf = (d: Date) =>
  Array.from({ length: 7 }, (_, i) => addDays(d, i - ((d.getDay() + 6) % 7)));

/** A day's tasks by time. Today also carries unfinished older tasks and anything finished today. */
export function tasksOn(tasks: Task[], day: Date, now: Date) {
  const isToday = sameDay(day, now);
  return tasks
    .filter((t) => {
      const at = new Date(t.scheduled_at);
      if (sameDay(at, day)) return true;
      if (!isToday) return false;
      return isTerminal(t) ? !!t.completed_at && sameDay(new Date(t.completed_at), day) : at < now;
    })
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
}

/** Whole minutes left to answer a check-in before it counts as missed. */
export const checkinMinutesLeft = (t: Task, now: Date) =>
  t.checkin_due_at == null
    ? 0
    : Math.max(
        0,
        Math.ceil((Date.parse(t.checkin_due_at) - now.getTime()) / 60_000) + CHECKIN_GRACE_MINS,
      );

export function durationLabel(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' ');
}
