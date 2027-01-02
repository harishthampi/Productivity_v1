import type { Mutation } from './queue';
import type { AttemptLog, Task } from './tasks';

/** An answer saved on this phone whose upload waits, so it can still be taken back. */
export type Held = { before: Task; log: AttemptLog; keys: string[] };

/** The part of the queue that may upload now: everything before the held answer, so order is kept. */
export function sendable(queue: Mutation[], held: Held | null): Mutation[] {
  const i = held ? queue.findIndex((m) => held.keys.includes(m.key)) : -1;
  return i < 0 ? queue : queue.slice(0, i);
}

type Data = { tasks: Task[]; logs: AttemptLog[]; queue: Mutation[] };
export const undoAnswer = ({ tasks, logs, queue }: Data, { before, log, keys }: Held): Data => ({
  tasks: tasks.map((t) => (t.id === before.id ? before : t)),
  logs: logs.filter((l) => l.idempotency_key !== log.idempotency_key),
  queue: queue.filter((m) => !keys.includes(m.key)),
});
