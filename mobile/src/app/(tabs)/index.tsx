import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, ProfileButton, RoundButton, StackCard, TopNav } from '../../components/stack';
import { Button, formatTime } from '../../components/ui';
import {
  addDays,
  checkinMinutesLeft,
  durationLabel,
  sameDay,
  tasksOn,
  weekOf,
} from '../../core/day';
import { CHECKIN_GRACE_MINS, deriveStatus, isTerminal, type Task } from '../../core/tasks';
import { useShownName } from '../../lib/auth';
import { notificationsAllowed } from '../../lib/notifications';
import { resolveTask, snoozeCheckin, undoLastAnswer, useHeld, useStore } from '../../lib/store';
import { makeStyles, tabular, type CardTone } from '../../theme';

function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

function useNotificationsAllowed() {
  const [allowed, setAllowed] = useState(true);
  useEffect(() => {
    const check = () =>
      void notificationsAllowed()
        .then(setAllowed)
        .catch(() => setAllowed(false));
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);
  return allowed;
}

const openCheckin = (id: string) => router.push({ pathname: '/task/[id]/checkin', params: { id } });
const openEdit = (id: string) => router.push({ pathname: '/task/[id]/edit', params: { id } });
const complete = (id: string) => {
  resolveTask(id, 'complete');
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
};
const minsUntil = (t: Task, now: Date) =>
  Math.max(1, Math.ceil((Date.parse(t.scheduled_at) - now.getTime()) / 60_000));

export default function TodayHub() {
  const s = useStyles();
  const tasks = useStore((st) => st.tasks);
  const logs = useStore((st) => st.logs);
  const snoozes = useStore((st) => st.snoozes);
  const held = useHeld();
  const name = useShownName();
  const now = useNow();
  const allowed = useNotificationsAllowed();
  const [picked, setPicked] = useState<Date | null>(null); // null = today, and stays today past midnight

  const day = picked ?? now;
  const isToday = sameDay(day, now);
  const pick = (d: Date) => setPicked(sameDay(d, now) ? null : d);

  const needsAnswer = (t: Task) =>
    deriveStatus(t, now) === 'checkin_pending' && !(snoozes[t.id] && new Date(snoozes[t.id]) > now);

  const feed = tasksOn(tasks, day, now);
  // A task from before today that was just marked missed would drop off the list and take Undo with it.
  const justAnswered =
    held && isToday && tasks.find((t) => t.id === held.before.id && isTerminal(t));
  if (justAnswered && !feed.includes(justAnswered)) feed.unshift(justAnswered);

  const open = feed.filter((t) => !isTerminal(t));
  const due = open.filter(needsAnswer);
  const running = open.filter((t) => deriveStatus(t, now) === 'reminded');
  const next = open.find((t) => deriveStatus(t, now) === 'scheduled');
  const weekday = day.toLocaleDateString([], { weekday: 'long' });

  const headline = () => {
    if (!isToday) {
      if (!feed.length) return `Nothing on ${weekday}`;
      return `${feed.length} task${feed.length === 1 ? '' : 's'} on ${weekday}`;
    }
    if (due.length)
      return due.length === 1 ? 'One task needs you now' : `${due.length} tasks need you now`;
    if (running.length) return 'In progress';
    if (next) return `You’re free until ${formatTime(next.scheduled_at)}`;
    if (open.length) return 'Snoozed for a few minutes';
    return feed.length ? 'That’s everything for today' : 'Nothing planned today';
  };

  const after = tasks
    .filter((t) => !isTerminal(t) && new Date(t.scheduled_at) >= addDays(day, 1))
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));

  const expandNext = isToday && !due.length && !running.length;

  const card = (t: Task, i: number) => {
    const terminal = isTerminal(t);
    const status = deriveStatus(t, now);
    const isDue = due.includes(t);
    const isRunning = status === 'reminded';
    const started = isRunning || status === 'checkin_pending'; // past its start time: answer it, don't edit it
    const isNext = isToday && t === next;
    const tone: CardTone = terminal
      ? 'done'
      : isDue
        ? 'now'
        : isRunning || isNext
          ? 'next'
          : 'later';
    const outcome = terminal && logs.filter((l) => l.task_id === t.id).at(-1)?.outcome;
    const doneText = outcome === 'completed_late' ? 'done late' : 'done on time';
    const canUndo = held?.before.id === t.id;
    const meta = [
      terminal
        ? t.status === 'completed'
          ? `${formatTime(t.scheduled_at)}, ${doneText}`
          : `${formatTime(t.scheduled_at)}, missed`
        : sameDay(new Date(t.scheduled_at), day)
          ? formatTime(t.scheduled_at)
          : new Date(t.scheduled_at).toLocaleDateString([], { weekday: 'short', day: 'numeric' }) +
            `, ${formatTime(t.scheduled_at)}`,
      isRunning &&
        (t.checkin_due_at ? `check-in at ${formatTime(t.checkin_due_at)}` : 'in progress'),
      status === 'checkin_pending' && !isDue && 'Snoozed',
      !terminal && t.attempt_number > 1 && `Attempt ${t.attempt_number}`,
    ]
      .filter(Boolean)
      .join(', ');

    return (
      <StackCard key={t.id} tone={tone} last={i === feed.length - 1}>
        <View style={s.row}>
          <Pressable
            accessibilityRole={terminal ? 'text' : 'button'}
            accessibilityLabel={`${t.title}, ${meta}${t.priority_tier === 'focus' ? ', focus' : ''}`}
            accessibilityHint={
              terminal ? undefined : started ? 'Opens the check-in' : 'Edits the task'
            }
            disabled={terminal}
            onPress={() => (started ? openCheckin(t.id) : openEdit(t.id))}
            style={({ pressed }) => [s.head, pressed && { opacity: 0.7 }]}
          >
            <View style={s.iconDisc}>
              <Icon name={t.priority_tier === 'focus' ? 'flag' : 'clock'} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.title} numberOfLines={2}>
                {t.title}
              </Text>
              <Text style={s.meta}>{meta}</Text>
            </View>
          </Pressable>
          {canUndo ? (
            <Button
              label="Undo"
              kind="outline"
              onPress={undoLastAnswer}
              accessibilityLabel={`Undo ${t.title}`}
            />
          ) : t.status === 'completed' ? (
            <Icon name="check" />
          ) : (
            !terminal &&
            !isDue && (
              <RoundButton
                icon="check"
                kind="outline"
                label={`Mark ${t.title} done`}
                onPress={() => complete(t.id)}
              />
            )
          )}
        </View>
        {isDue && <DueBody task={t} now={now} />}
        {isNext && expandNext && (
          <View>
            <Text style={s.figure}>{durationLabel(minsUntil(t, now))}</Text>
            <Text style={s.meta}>until it starts</Text>
          </View>
        )}
      </StackCard>
    );
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.row}>
          <ProfileButton name={name} />
          <View style={s.dayNav}>
            <RoundButton icon="back" label="Previous day" onPress={() => pick(addDays(day, -1))} />
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Returns to today"
              disabled={isToday}
              onPress={() => setPicked(null)}
              style={s.dayTitle}
            >
              <Text style={s.dayTitleText}>
                {isToday ? 'Today' : day.toLocaleDateString([], { month: 'short', day: 'numeric' })}
              </Text>
            </Pressable>
            <RoundButton icon="forward" label="Next day" onPress={() => pick(addDays(day, 1))} />
          </View>
        </View>

        <View style={s.week}>
          {weekOf(day).map((d) => {
            const on = sameDay(d, day);
            const count = tasks.filter(
              (t) => !isTerminal(t) && sameDay(new Date(t.scheduled_at), d),
            ).length;
            return (
              <Pressable
                key={d.toDateString()}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}, ${count} open`}
                onPress={() => pick(d)}
                style={[s.weekDay, on && s.weekDayOn]}
              >
                <Text style={[s.weekLetter, on && s.weekLetterOn]}>
                  {d.toLocaleDateString([], { weekday: 'narrow' })}
                </Text>
                <Text style={s.weekNumber}>{d.getDate()}</Text>
                <View style={[s.weekDot, count > 0 && s.weekDotOn]} />
              </Pressable>
            );
          })}
        </View>

        <TopNav active="today" addLabel="New task" onAdd={() => openEdit('new')} />

        {!allowed && (
          <Pressable
            accessibilityRole="button"
            onPress={() => Linking.openSettings()}
            style={s.notice}
          >
            <Text style={s.noticeText}>
              Notifications are off, so check-ins can’t reach you. Tap to open Settings.
            </Text>
          </Pressable>
        )}

        <Text style={s.h1} accessibilityRole="header" accessibilityLiveRegion="polite">
          {headline()}
        </Text>
        {feed.length === 0 && <Text style={s.empty}>Tap + to add a task.</Text>}
        <View>{feed.map(card)}</View>

        {after.length > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => pick(new Date(after[0].scheduled_at))}
            style={s.after}
          >
            <Text style={s.afterText}>
              {after.length} later. Next: {after[0].title},{' '}
              {new Date(after[0].scheduled_at).toLocaleDateString([], {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}
            </Text>
            <Icon name="forward" />
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const BARS = 30;

/** The open check-in: time left before it counts as missed, and the two answers. */
function DueBody({ task, now }: { task: Task; now: Date }) {
  const s = useStyles();
  const left = checkinMinutesLeft(task, now);
  const lit = Math.ceil((left / CHECKIN_GRACE_MINS) * BARS);
  return (
    <>
      <View style={s.ask}>
        <Text style={s.question}>Did you finish?</Text>
        <Text style={s.meta}>{left} min left</Text>
      </View>
      <View
        style={s.bars}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {Array.from({ length: BARS }, (_, i) => (
          <View key={i} style={[s.bar, i < lit && s.barLit]} />
        ))}
      </View>
      <View style={s.actions}>
        <Button
          label="Yes, done"
          kind="primary"
          onPress={() => complete(task.id)}
          style={{ flex: 3 }}
        />
        <Button
          label="Not yet"
          kind="outline"
          onPress={() => openCheckin(task.id)}
          style={{ flex: 2 }}
        />
      </View>
      <Pressable accessibilityRole="button" onPress={() => snoozeCheckin(task.id)} style={s.snooze}>
        <Text style={s.meta}>Snooze 5 min</Text>
      </Pressable>
    </>
  );
}

const useStyles = makeStyles((t) => ({
  content: { padding: 12, paddingBottom: 40, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dayNav: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  dayTitle: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  dayTitleText: { fontSize: 17, fontWeight: '600', color: t.text, ...tabular },
  week: { flexDirection: 'row', gap: 4 },
  weekDay: {
    flex: 1,
    minHeight: 62,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: t.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  weekDayOn: { borderColor: t.accent, borderWidth: 2, backgroundColor: t.card },
  weekLetter: { fontSize: 12, color: t.muted },
  weekLetterOn: { color: t.accent },
  weekNumber: { fontSize: 16, fontWeight: '600', color: t.text, ...tabular },
  weekDot: { width: 4, height: 4, borderRadius: 2 },
  weekDotOn: { backgroundColor: t.accent },
  h1: { fontSize: 28, letterSpacing: -0.5, color: t.text, marginTop: 4, marginHorizontal: 4 },
  empty: { fontSize: 15, color: t.muted, marginHorizontal: 4 },
  notice: { padding: 16, borderRadius: 20, backgroundColor: '#3A2A10' },
  noticeText: { fontSize: 15, fontWeight: '500', color: '#FBBF24' },
  head: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  iconDisc: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '500', color: t.text },
  meta: { fontSize: 14, color: t.text, ...tabular },
  figure: { fontSize: 44, letterSpacing: -1, color: t.text, ...tabular },
  ask: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  question: { fontSize: 28, letterSpacing: -0.5, color: t.text },
  bars: { flexDirection: 'row', gap: 3 },
  bar: { flex: 1, height: 26, borderRadius: 4, backgroundColor: 'rgba(255, 255, 255, 0.28)' },
  barLit: { backgroundColor: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: 8 },
  snooze: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  after: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 24,
    backgroundColor: t.card,
  },
  afterText: { flex: 1, fontSize: 14, color: t.text, ...tabular },
}));
