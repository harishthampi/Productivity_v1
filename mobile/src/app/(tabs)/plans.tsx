import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, ProfileButton, RoundButton, TopNav } from '../../components/stack';
import { Button, Card, formatTime } from '../../components/ui';
import { addDays, sameDay, weekOf } from '../../core/day';
import { useShownName } from '../../lib/auth';
import {
  backendReady,
  listEvents,
  listSquads,
  useLive,
  type Event,
  type Invite,
  type RsvpStatus,
  type Squad,
} from '../../lib/social';
import { makeStyles, tabular, useTheme } from '../../theme';

const MY_RSVP: Record<RsvpStatus, string> = {
  bench: 'You’re on the bench',
  invited: 'Waiting for your reply',
  accepted: 'You’re going',
  declined: 'You declined',
  time_change_requested: 'You asked for a new time',
};
type Plan = Event & { invites?: Invite[]; myInvite?: Invite };

const openEvent = (id: string) => router.push({ pathname: '/event/[id]', params: { id } });
const newPlan = () => router.push('/event/new');

export default function Plans() {
  const s = useStyles();
  const t = useTheme();
  const name = useShownName();
  const events = useLive(listEvents);
  const squads = useLive(listSquads);
  const [picked, setPicked] = useState<Date | null>(null);
  const { refresh: refreshEvents } = events;
  const { refresh: refreshSquads } = squads;
  useFocusEffect(
    useCallback(() => {
      if (!backendReady) return;
      refreshEvents();
      refreshSquads();
    }, [refreshEvents, refreshSquads]),
  );

  const header = (
    <>
      <View style={s.identity}>
        <ProfileButton name={name} />
        <View style={{ flex: 1 }}>
          <Text style={s.small}>Hello</Text>
          <Text style={s.name}>{name}</Text>
        </View>
      </View>
      <TopNav active="plans" addLabel="New plan" onAdd={newPlan} />
    </>
  );

  if (!backendReady) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <View style={s.content}>
          {header}
          <Card>
            <Text style={s.cardTitle}>Plans need a backend</Text>
            <Text style={s.small}>
              Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in mobile/.env, then
              restart the app.
            </Text>
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  const plans: Plan[] = [...(events.data?.hosting ?? []), ...(events.data?.invited ?? [])].sort(
    (a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at),
  );
  const at = (p: Plan) => new Date(p.scheduled_at);
  const today = new Date();
  // Open on the next day that has a plan, so a plan next week isn't hidden behind an empty today.
  const upcoming = plans.find((p) => at(p) >= addDays(today, 0));
  const day = picked ?? (upcoming ? at(upcoming) : today);
  const shown = plans.filter((p) => sameDay(at(p), day));
  const later = plans.filter((p) => at(p) >= addDays(day, 1));
  const dayName = sameDay(day, today) ? 'today' : day.toLocaleDateString([], { weekday: 'long' });
  const on = dayName === 'today' ? 'today' : `on ${dayName}`;
  const error = events.error ?? squads.error;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.content}>
        {header}
        <Text style={s.h1} accessibilityRole="header">
          {!events.data && !error
            ? 'Loading plans…'
            : shown.length
              ? `${shown.length} plan${shown.length === 1 ? '' : 's'} ${on}`
              : `No plans ${on}`}
        </Text>
        {error && <Text style={s.error}>{error}</Text>}

        <View style={s.columns}>
          <View style={s.rail}>
            <RoundButton
              icon="up"
              label="Previous week"
              onPress={() => setPicked(addDays(day, -7))}
            />
            {weekOf(day).map((d) => {
              const selected = sameDay(d, day);
              const count = plans.filter((p) => sameDay(at(p), d)).length;
              return (
                <Pressable
                  key={d.toDateString()}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}, ${count} plan${count === 1 ? '' : 's'}`}
                  onPress={() => setPicked(d)}
                >
                  <LinearGradient
                    colors={selected ? t.now : ['transparent', 'transparent']}
                    style={s.railDay}
                  >
                    {/* Days with plans are bright; empty ones are dimmed. */}
                    <Text style={[s.railNumber, !count && !selected && s.dim]}>{d.getDate()}</Text>
                    <Text style={[s.railName, !count && !selected && s.dim]}>
                      {d.toLocaleDateString([], { weekday: 'short' })}
                    </Text>
                  </LinearGradient>
                </Pressable>
              );
            })}
            <RoundButton icon="down" label="Next week" onPress={() => setPicked(addDays(day, 7))} />
          </View>

          <View style={s.main}>
            {shown.map((p) => (
              <PlanCard key={p.id} plan={p} />
            ))}
            {events.data && plans.length === 0 && (
              <Text style={s.small}>Tap + to start one with a squad or a few friends.</Text>
            )}
            {later.length > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setPicked(at(later[0]))}
                style={s.squad}
              >
                <Text style={[s.small, { flex: 1 }]}>
                  {later.length} later. Next: {later[0].title},{' '}
                  {at(later[0]).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                </Text>
                <Icon name="forward" />
              </Pressable>
            )}

            <Text style={s.section}>Your squads</Text>
            {squads.data?.length === 0 && (
              <Text style={s.small}>Save a group of friends you invite often.</Text>
            )}
            {squads.data?.map((sq) => (
              <SquadRow key={sq.id} squad={sq} />
            ))}
            <Button
              label="New squad"
              onPress={() => router.push({ pathname: '/squad/[id]', params: { id: 'new' } })}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function PlanCard({ plan: p }: { plan: Plan }) {
  const s = useStyles();
  const t = useTheme();
  const invites = p.invites ?? [];
  const going = invites.filter((i) => i.rsvp_status === 'accepted').length;
  const changes = invites.filter((i) => i.rsvp_status === 'time_change_requested');
  const target = p.max_spots ?? p.min_accepted_quorum;
  const status = p.myInvite
    ? MY_RSVP[p.myInvite.rsvp_status]
    : target
      ? `${going} of ${target} spots filled`
      : `${going} going`;
  const ask =
    changes.length > 1
      ? `${changes.length} people asked for a new time`
      : changes[0] &&
        `${changes[0].invitee_display_name} asked for ${changes[0].proposed_times.map((x) => formatTime(x)).join(' or ')}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[p.title, formatTime(p.scheduled_at), p.location_text, status, ask]
        .filter(Boolean)
        .join(', ')}
      onPress={() => openEvent(p.id)}
      style={({ pressed }) => pressed && { opacity: 0.8 }}
    >
      <LinearGradient colors={t.plain} style={s.plan}>
        <Text style={s.cardTitle}>{p.title}</Text>
        <Text style={s.small}>{[p.location_text, status].filter(Boolean).join(', ')}</Text>
        <Text style={s.time}>{formatTime(p.scheduled_at)}</Text>
        {!p.myInvite && !!target && target <= 12 && (
          <View style={s.spots}>
            {Array.from({ length: target }, (_, i) => (
              <View key={i} style={[s.spot, i < going && s.spotOn]} />
            ))}
          </View>
        )}
        {!!ask && (
          <LinearGradient colors={t.now} style={s.ask}>
            <Text style={s.askText}>{ask}</Text>
            <Icon name="forward" />
          </LinearGradient>
        )}
      </LinearGradient>
    </Pressable>
  );
}

function SquadRow({ squad }: { squad: Squad }) {
  const s = useStyles();
  const primary = squad.squad_members.filter((m) => m.default_tier === 'primary').length;
  return (
    <View style={s.squad}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Edits the squad"
        onPress={() => router.push({ pathname: '/squad/[id]', params: { id: squad.id } })}
        style={s.squadName}
      >
        <Text style={s.cardTitle}>{squad.name}</Text>
        <Text style={s.small}>
          {primary} primary, {squad.squad_members.length - primary} bench
        </Text>
      </Pressable>
      <Button
        label="Plan"
        kind="outline"
        accessibilityLabel={`Plan with ${squad.name}`}
        onPress={() => router.push({ pathname: '/event/new', params: { squad: squad.id } })}
      />
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  content: { padding: 12, gap: 14, paddingBottom: 40 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 16, fontWeight: '500', color: t.text },
  small: { fontSize: 14, color: t.muted, ...tabular },
  h1: { fontSize: 34, letterSpacing: -0.8, color: t.text, marginHorizontal: 4 },
  error: { fontSize: 14, color: t.danger },
  columns: { flexDirection: 'row', gap: 8 },
  // The selected day runs off the left edge of the screen.
  rail: { width: 64, marginLeft: -12, alignItems: 'center', gap: 4 },
  railDay: {
    width: 64,
    minHeight: 60,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railNumber: { fontSize: 22, fontWeight: '500', color: t.text, ...tabular },
  railName: { fontSize: 12, color: t.text },
  dim: { color: '#8A847E' },
  main: { flex: 1, gap: 8 },
  plan: { borderRadius: 24, padding: 14, gap: 6 },
  cardTitle: { fontSize: 16, fontWeight: '500', color: t.text },
  time: { fontSize: 24, letterSpacing: -0.5, color: t.text, ...tabular },
  spots: { flexDirection: 'row', gap: 3, marginVertical: 4 },
  spot: { flex: 1, height: 6, borderRadius: 3, backgroundColor: 'rgba(255, 255, 255, 0.22)' },
  spotOn: { backgroundColor: '#FFFFFF' },
  ask: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  askText: { flex: 1, fontSize: 14, fontWeight: '500', color: t.text, ...tabular },
  section: { fontSize: 14, color: t.text, marginTop: 8, marginLeft: 8 },
  squad: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: t.card,
  },
  squadName: { flex: 1, minHeight: 44, justifyContent: 'center' },
}));
