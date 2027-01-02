import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DateTimeField } from '../../../components/DateTimeField';
import { RoundButton, StackCard } from '../../../components/stack';
import { Button, formatTime, formatWhen } from '../../../components/ui';
import { sameDay } from '../../../core/day';
import { computeStats, deriveStatus, isTerminal, retryPresets } from '../../../core/tasks';
import { resolveTask, undoLastAnswer, useHeld, useStore } from '../../../lib/store';
import { makeStyles, tabular } from '../../../theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
const PRESETS = [
  { label: 'In 1 hour', tone: 'now' },
  { label: 'In 3 hours', tone: 'next' },
  { label: 'Tomorrow', tone: 'later' },
] as const;

export default function Checkin() {
  const s = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const task = useStore((st) => st.tasks.find((t) => t.id === id));
  const logs = useStore((st) => st.logs);
  const held = useHeld();
  const [opened] = useState(() => new Date());
  const times = retryPresets(opened).map((p) => p.at);
  // Opened by tapping a task that has started but isn't due for its check-in yet.
  const [early] = useState(() => !!task && deriveStatus(task, opened) === 'reminded');
  const [picking, setPicking] = useState(false);
  const [custom, setCustom] = useState(() => new Date(Date.now() + 60 * 60_000));
  const [moved, setMoved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = (fn: () => void) => () => {
    try {
      fn();
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const retry = (at: Date) => act(() => (resolveTask(id, 'retry', at), setMoved(true)));
  const streak = computeStats(logs).streak;

  const body = () => {
    if (!task) return <Text style={s.sub}>Task not found.</Text>;
    if (isTerminal(task)) {
      return (
        <>
          <Text style={s.title}>{task.title}</Text>
          <Text style={s.sub}>{task.status === 'completed' ? 'Done' : 'Marked as missed'}</Text>
        </>
      );
    }
    if (moved) {
      const at = new Date(task.scheduled_at);
      return (
        <View accessibilityLiveRegion="polite" style={{ gap: 12 }}>
          <Text style={s.title} accessibilityRole="header">
            {early ? 'We’ll remind you' : 'We’ll ask again'}{' '}
            {sameDay(at, new Date()) ? `at ${formatTime(at)}` : formatWhen(at)}
          </Text>
          <Text style={s.sub}>{task.title} stays open until then.</Text>
        </View>
      );
    }
    return (
      <>
        <Text style={s.title} accessibilityRole="header">
          {early ? 'Do it later?' : 'When should we ask again?'}
        </Text>
        <Text style={s.sub}>
          {task.title}, {formatTime(task.scheduled_at)}
          {early && task.checkin_due_at
            ? `\nWe’ll check in at ${formatTime(task.checkin_due_at)}.`
            : ''}
          {streak > 1 ? `\nYou’ve been on time ${streak} times in a row.` : ''}
        </Text>
        <View style={{ marginTop: 12 }}>
          {PRESETS.map((p, i) => (
            <Pressable
              key={p.label}
              accessibilityRole="button"
              accessibilityLabel={`${p.label}, ${formatTime(times[i])}`}
              onPress={retry(times[i])}
            >
              <StackCard tone={p.tone} style={s.option}>
                <Text style={s.optionLabel}>{p.label}</Text>
                <Text style={s.optionTime}>{formatTime(times[i])}</Text>
              </StackCard>
            </Pressable>
          ))}
          <StackCard tone="plain" last>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: picking }}
              onPress={() => setPicking(!picking)}
              style={s.another}
            >
              <Text style={s.optionLabel}>Another time</Text>
              <Text style={s.optionTime}>Pick</Text>
            </Pressable>
            {picking && (
              <View style={{ gap: 12 }}>
                <View style={{ alignItems: 'flex-start' }}>
                  <DateTimeField value={custom} onChange={setCustom} />
                </View>
                <Button
                  label={`Ask again ${formatWhen(custom)}`}
                  kind="primary"
                  onPress={retry(custom)}
                />
              </View>
            )}
          </StackCard>
        </View>
        <Button
          label="Edit or delete task"
          kind="ghost"
          onPress={() => router.replace({ pathname: '/task/[id]/edit', params: { id } })}
        />
      </>
    );
  };

  const footer = () => {
    if (!task || isTerminal(task))
      return <Button label="Close" kind="primary" onPress={close} style={{ flex: 1 }} />;
    if (moved)
      return (
        <>
          {held?.before.id === id && (
            <Button
              label="Undo"
              onPress={() => (undoLastAnswer(), setMoved(false))}
              style={{ flex: 2 }}
            />
          )}
          <Button label="Back to Today" kind="primary" onPress={close} style={{ flex: 3 }} />
        </>
      );
    return (
      <>
        <Button
          label="It’s done"
          kind="primary"
          onPress={act(() => {
            resolveTask(id, 'complete');
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
              () => {},
            );
            close();
          })}
          style={{ flex: 1 }}
        />
        <Button
          label="Mark as missed"
          onPress={act(() => (resolveTask(id, 'miss'), close()))}
          style={{ flex: 1 }}
        />
      </>
    );
  };

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
        <RoundButton icon="close" label="Close" onPress={close} />
        {body()}
        {error && (
          <Text style={s.error} accessibilityLiveRegion="assertive">
            {error}
          </Text>
        )}
      </ScrollView>
      <View style={s.footer}>{footer()}</View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((t) => ({
  screen: { flex: 1, backgroundColor: t.bg },
  pad: { padding: 12, gap: 12 },
  title: { fontSize: 34, letterSpacing: -0.8, color: t.text, marginTop: 12, marginHorizontal: 4 },
  sub: { fontSize: 15, lineHeight: 21, color: t.muted, marginHorizontal: 4, ...tabular },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  optionLabel: { fontSize: 16, fontWeight: '500', color: t.text },
  optionTime: { fontSize: 26, letterSpacing: -0.5, color: t.text, ...tabular },
  another: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  error: { fontSize: 15, color: t.danger, marginHorizontal: 4 },
  footer: { flexDirection: 'row', gap: 8, padding: 12 },
}));
