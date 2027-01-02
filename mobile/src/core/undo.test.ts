import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTask, resolveCheckin } from './tasks.ts';
import { enqueue, type Mutation } from './queue.ts';
import { sendable, undoAnswer, type Held } from './undo.ts';

const T = new Date('2027-01-04T15:00:00Z');
const before = createTask({ title: 'Report', scheduled_at: T }, 'a', T);
const created: Mutation = { key: 'create', op: 'upsert_task', payload: before };

const answered = () => {
  const { task, log } = resolveCheckin(before, 'complete', T, 'log-1');
  const held: Held = { before, log, keys: ['upsert-1', 'log-1'] };
  let queue = [created];
  queue = enqueue(queue, { key: 'upsert-1', op: 'upsert_task', payload: task });
  queue = enqueue(queue, { key: 'log-1', op: 'insert_log', payload: log });
  return { state: { tasks: [task], logs: [log], queue }, held };
};

test('a held answer does not upload, and neither does anything after it', () => {
  const { state, held } = answered();
  const later = enqueue(state.queue, { key: 'x', op: 'delete_task', payload: { id: 'b' } });
  assert.deepEqual(sendable(later, held), [created]);
  assert.equal(sendable(later, null), later);
});

test('undo restores the task and removes only that answer', () => {
  const { state, held } = answered();
  const later: Mutation = { key: 'x', op: 'delete_task', payload: { id: 'b' } };
  const out = undoAnswer({ ...state, queue: [...state.queue, later] }, held);
  assert.deepEqual(out, { tasks: [before], logs: [], queue: [created, later] });
});
