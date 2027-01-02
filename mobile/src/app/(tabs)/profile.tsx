import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { StackCard, TopNav } from '../../components/stack';
import { Avatar, Button, Card, Field, Label } from '../../components/ui';
import {
  computeStats,
  TIME_WINDOWS,
  timeWindowStats,
  type AttemptLog,
  type TimeWindow,
} from '../../core/tasks';
import { accountLabel, deleteAccount, signOut, useAuthUser, useShownName } from '../../lib/auth';
import { notificationsAllowed } from '../../lib/notifications';
import { backendReady, getMyName, setMyName } from '../../lib/social';
import { pendingSyncCount, setDefaultCheckinDelay, useStore } from '../../lib/store';
import { makeStyles, tabular, useTheme } from '../../theme';

const DELAYS: { label: string; value: number | null }[] = [
  { label: '15m', value: 15 },
  { label: '30m', value: 30 },
  { label: '60m', value: 60 },
  { label: 'Off', value: null },
];
const WINDOW_HOURS: Record<TimeWindow, string> = {
  Morning: '5 AM – 12 PM',
  Afternoon: '12 PM – 5 PM',
  Evening: '5 PM – 5 AM',
};
const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);
const DAY = 86_400_000;

function toCsv(logs: AttemptLog[], titles: Map<string, string>) {
  const q = (v: string | number | null) => (v == null ? '' : `"${String(v).replace(/"/g, '""')}"`);
  const rows = [...logs]
    .sort((a, b) => a.resolved_at.localeCompare(b.resolved_at))
    .map((l) =>
      [
        titles.get(l.task_id) ?? '(deleted task)',
        l.attempt_number,
        l.scheduled_at,
        l.resolved_at,
        l.outcome,
        l.retry_target_at,
      ]
        .map(q)
        .join(','),
    );
  return ['task,attempt,scheduled_at,resolved_at,outcome,retry_target_at', ...rows].join('\n');
}

export default function Profile() {
  const s = useStyles();
  const t = useTheme();
  const logs = useStore((st) => st.logs);
  const tasks = useStore((st) => st.tasks);
  const defaultDelay = useStore((st) => st.settings.defaultCheckinDelay);
  const [now] = useState(() => Date.now());

  const recent = logs.filter((l) => now - Date.parse(l.resolved_at) <= 30 * DAY);
  const month = computeStats(recent);
  const finals = month.onTime + month.late + month.failed;
  const score = pct(month.onTime, finals);
  const streak = computeStats(logs).streak;
  const { by, best } = timeWindowStats(recent);

  const exportLog = () =>
    void Share.share({
      title: 'PulsePlan accountability log',
      message: toCsv(logs, new Map(tasks.map((t) => [t.id, t.title]))),
    });

  const totals = [
    { label: 'on time', n: month.onTime },
    ...(month.late ? [{ label: 'late', n: month.late }] : []),
    { label: 'retried', n: month.retried },
    { label: 'missed', n: month.failed },
  ];
  const ringColor = { Morning: t.accent, Afternoon: t.afternoon, Evening: t.primary };

  return (
    <SafeAreaView edges={['top']} style={s.screen}>
      <ScrollView contentContainerStyle={s.content}>
        <Identity />
        <TopNav
          addLabel="New task"
          onAdd={() => router.push({ pathname: '/task/[id]/edit', params: { id: 'new' } })}
        />

        <View
          style={s.rings}
          accessible
          accessibilityLabel={
            finals
              ? `Reliability score ${score} percent over the last 30 days`
              : 'Reliability score: no finished tasks in the last 30 days'
          }
        >
          <Rings
            rings={TIME_WINDOWS.map((w) => ({
              color: ringColor[w],
              value: by[w].total ? by[w].onTime / by[w].total : 0,
            }))}
          />
          <View style={s.ringText}>
            <Text style={s.score}>{finals ? `${score}%` : '–'}</Text>
            <Text style={[s.muted, { textAlign: 'center' }]}>Reliability{'\n'}score</Text>
          </View>
        </View>
        <View style={s.totals}>
          {totals.map((c) => (
            <Text key={c.label} style={s.muted}>
              <Text style={s.total}>{c.n}</Text> {c.label}
            </Text>
          ))}
        </View>
        <Text style={[s.muted, { textAlign: 'center' }]}>Last 30 days</Text>

        <View>
          <StackCard tone="now">
            <Text style={s.streak}>{streak} in a row</Text>
            <Text style={s.onCard}>
              {streak ? 'finished on time' : 'Finish a task on time to start a streak'}
            </Text>
          </StackCard>
          <StackCard tone="later" last>
            <Text style={s.rowTitle}>
              {best ? `You’re most on time in the ${best.toLowerCase()}` : 'On time by time of day'}
            </Text>
            <View style={s.windows}>
              {TIME_WINDOWS.map((w) => (
                <View key={w} style={{ flex: 1, gap: 2 }} accessible>
                  <Text style={s.windowValue}>
                    {by[w].total ? `${pct(by[w].onTime, by[w].total)}%` : '–'}
                  </Text>
                  <View style={s.windowName}>
                    <View style={[s.windowDot, { backgroundColor: ringColor[w] }]} />
                    <Text style={s.onCard}>{w}</Text>
                  </View>
                  <Text style={s.windowHours}>{WINDOW_HOURS[w]}</Text>
                </View>
              ))}
            </View>
          </StackCard>
        </View>

        <Card>
          <Label>Preferences</Label>
          <Text style={s.rowTitle}>Default check-in window</Text>
          <View style={s.chips}>
            {DELAYS.map((d) => (
              <Button
                key={d.label}
                label={d.label}
                selected={defaultDelay === d.value}
                onPress={() => setDefaultCheckinDelay(d.value)}
                style={s.chip}
              />
            ))}
          </View>
          <NotificationRow />
          <Button label="Export log as CSV" onPress={exportLog} disabled={logs.length === 0} />
        </Card>

        {backendReady && <NameRow />}
        <AccountSection />
        <Text style={[s.muted, { textAlign: 'center' }]}>Only you can see these numbers</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const RING = { size: 232, width: 12, gap: 5 };

/** Concentric progress rings, outermost first. `value` is 0..1. */
function Rings({ rings }: { rings: { color: string; value: number }[] }) {
  const t = useTheme();
  const c = RING.size / 2;
  return (
    <Svg width={RING.size} height={RING.size}>
      {rings.flatMap(({ color, value }, i) => {
        const r = c - RING.width / 2 - i * (RING.width + RING.gap);
        const length = 2 * Math.PI * r;
        const ring = { cx: c, cy: c, r, fill: 'none', strokeWidth: RING.width };
        return [
          <Circle key={`${i}-track`} {...ring} stroke={t.inactive} />,
          // A zero-length round stroke would still draw a dot.
          value > 0 && (
            <Circle
              key={`${i}-value`}
              {...ring}
              stroke={color}
              strokeLinecap="round"
              strokeDasharray={[length * value, length]}
              transform={`rotate(-90 ${c} ${c})`}
            />
          ),
        ];
      })}
    </Svg>
  );
}

function Identity() {
  const s = useStyles();
  const user = useAuthUser();
  const shown = useShownName();
  return (
    <View style={s.identity}>
      <Avatar name={shown} size={48} />
      <View style={{ flex: 1 }}>
        <Text style={s.idName}>{shown}</Text>
        <Text style={s.muted}>
          {!backendReady ? 'On this device' : user ? accountLabel(user) : 'Not signed in'}
        </Text>
      </View>
    </View>
  );
}

function AccountSection() {
  const s = useStyles();
  const user = useAuthUser();
  const [msg, setMsg] = useState<string | null>(null);
  const leave = (fn: () => Promise<void>) => () =>
    void fn().then(
      () => router.replace(backendReady ? '/welcome' : '/'),
      (e: Error) => setMsg(e.message),
    );
  const unsynced = () => {
    const n = pendingSyncCount();
    return n ? ` ${n} change${n === 1 ? '' : 's'} haven’t synced yet and will be lost.` : '';
  };
  const confirmDelete = () =>
    Alert.alert(
      backendReady ? 'Delete account?' : 'Delete all data?',
      backendReady
        ? 'This permanently deletes your account, tasks, stats, squads and the plans you host. Friends’ plans keep your name but lose the link to you. This can’t be undone.'
        : 'This permanently deletes every task and stat on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: leave(deleteAccount) },
      ],
    );
  const confirmSignOut = () =>
    Alert.alert(
      'Sign out?',
      `Your data stays in your account; this phone is cleared.${unsynced()}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: leave(signOut) },
      ],
    );

  if (user === undefined) return null;
  const guest = !user || user.is_anonymous;
  return (
    <Card>
      <Label>Account</Label>
      {!backendReady ? (
        <Text style={s.muted}>Your data is stored only on this device.</Text>
      ) : guest ? (
        <>
          <Text style={s.muted}>
            You’re using PulsePlan as a guest. Sign in to keep your data if you change phones.
          </Text>
          <Button label="Sign in" kind="primary" onPress={() => router.push('/welcome')} />
        </>
      ) : (
        <>
          <Text style={s.muted}>Signed in as {accountLabel(user)}</Text>
          <Button label="Sign out" onPress={confirmSignOut} />
        </>
      )}
      {(!backendReady || user) && (
        <Button
          label={backendReady ? 'Delete account' : 'Delete all data'}
          kind="danger"
          onPress={confirmDelete}
        />
      )}
      {msg && <Text style={s.error}>{msg}</Text>}
    </Card>
  );
}

function NotificationRow() {
  const s = useStyles();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    notificationsAllowed().then(setAllowed, () => setAllowed(false));
  }, []);
  return (
    <View style={s.notifRow}>
      <Text style={s.rowTitle}>
        Notifications: {allowed == null ? '…' : allowed ? 'On' : 'Off'}
      </Text>
      <Button label="Settings" kind="ghost" onPress={() => void Linking.openSettings()} />
    </View>
  );
}

function NameRow() {
  const s = useStyles();
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    getMyName().then(setName, (e: Error) => setMsg(e.message));
  }, []);
  const save = () =>
    setMyName(name).then(
      () => setMsg('Saved'),
      (e: Error) => setMsg(e.message),
    );
  return (
    <Card>
      <Label>Name shown on your invites</Label>
      <Field
        value={name}
        onChangeText={setName}
        placeholder="Your name"
        accessibilityLabel="Your name"
      />
      <Button label="Save name" onPress={() => void save()} />
      {msg && <Text style={s.muted}>{msg}</Text>}
    </Card>
  );
}

const useStyles = makeStyles((t) => ({
  screen: { flex: 1 },
  content: { padding: 12, gap: 14, paddingBottom: 40 },
  muted: { fontSize: 14, color: t.muted, ...tabular },
  error: { fontSize: 14, color: t.danger },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  idName: { fontSize: 18, fontWeight: '500', color: t.text },
  rings: { alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  ringText: { position: 'absolute', alignItems: 'center' },
  score: { fontSize: 44, letterSpacing: -1, color: t.text, ...tabular },
  totals: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', gap: 8 },
  total: { fontSize: 20, fontWeight: '500', color: t.text },
  streak: { fontSize: 44, letterSpacing: -1, color: t.text, ...tabular },
  onCard: { fontSize: 14, fontWeight: '500', color: t.text },
  windows: { flexDirection: 'row', gap: 8 },
  windowValue: { fontSize: 26, letterSpacing: -0.5, color: t.text, ...tabular },
  windowName: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  windowDot: { width: 8, height: 8, borderRadius: 4 },
  windowHours: { fontSize: 12, color: t.text, ...tabular },
  rowTitle: { fontSize: 15, fontWeight: '500', color: t.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44 },
  notifRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
}));
