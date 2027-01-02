import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkinMinutesLeft, durationLabel, sameDay, tasksOn, weekOf } from './day.ts';
import { createTask, resolveCheckin, type Task } from './tasks.ts';

const now = new Date(2027, 0, 6, 12, 0); // Wednesday noon, local time
const task = (id: string, d: Date): Task => createTask({ title: id, scheduled_at: d }, id, now);

test('weeks run Monday to Sunday, also when the day is a Sunday', () => {
  for (const d of [now, new Date(2027, 0, 10, 23, 0), new Date(2027, 0, 4)]) {
    const w = weekOf(d);
    assert.equal(w.length, 7);
    assert.ok(sameDay(w[0], new Date(2027, 0, 4)));
    assert.ok(sameDay(w[6], new Date(2027, 0, 10)));
  }
});

test('today also shows unfinished older tasks and ones finished today; other days only their own', () => {
  const old = task('old', new Date(2027, 0, 4, 9));
  const late = resolveCheckin(task('late', new Date(2027, 0, 5, 9)), 'complete', now, 'k').task;
  const soon = task('soon', new Date(2027, 0, 6, 15));
  const friday = task('friday', new Date(2027, 0, 8, 9));
  const all = [friday, soon, late, old];
  const ids = (d: Date) => tasksOn(all, d, now).map((t) => t.id);
  assert.deepEqual(ids(now), ['old', 'late', 'soon']);
  assert.deepEqual(ids(new Date(2027, 0, 8)), ['friday']);
  assert.deepEqual(ids(new Date(2027, 0, 5)), ['late']);
});

test('check-in countdown runs from 60 to 0 minutes', () => {
  const t = task('a', now); // check-in due 12:30, closes 13:30
  const left = (h: number, m: number) => checkinMinutesLeft(t, new Date(2027, 0, 6, h, m));
  assert.equal(left(12, 30), 60);
  assert.equal(left(13, 12), 18);
  assert.equal(left(14, 0), 0);
});

test('durations', () => {
  assert.equal(durationLabel(168), '2 h 48 min');
  assert.equal(durationLabel(120), '2 h');
  assert.equal(durationLabel(5), '5 min');
});
