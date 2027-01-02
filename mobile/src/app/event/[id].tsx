import { router, useLocalSearchParams } from 'expo-router';
import * as SMS from 'expo-sms';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RsvpActions } from '../../components/RsvpActions';
import { Icon, StackCard } from '../../components/stack';
import { Avatar, Button, Card, Field, formatTime, formatWhen } from '../../components/ui';
import { sameDay } from '../../core/day';
import {
  approveTimeChange,
  getEvent,
  inviteLink,
  promoteNextBench,
  rejectTimeChange,
  saveSquad,
  useLive,
  type Event,
  type Invite,
} from '../../lib/social';
import { makeStyles, tabular } from '../../theme';

const STATUS: Record<Invite['rsvp_status'], string> = {
  accepted: 'Accepted',
  time_change_requested: 'Asked for a new time',
  invited: 'Invited',
  declined: 'Declined',
  bench: 'Waiting',
};

const isPhone = (ref: string | null): ref is string => !!ref && /^\+?[\d\s().-]{6,}$/.test(ref);

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

/** Screen frame with the "Plans" back button. */
function Frame({ children }: { children: ReactNode }) {
  const s = useStyles();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to Plans"
          onPress={goBack}
          style={({ pressed }) => [s.back, pressed && { opacity: 0.7 }]}
        >
          <Icon name="back" />
          <Text style={s.name}>Plans</Text>
        </Pressable>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export default function EventDetail() {
  const s = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => getEvent(id), [id]);
  const { data, error, refresh } = useLive(load, id);
  const [msg, setMsg] = useState<string | null>(null);
  const [movedTo, setMovedTo] = useState<string | null>(null);
  const [canText, setCanText] = useState(false);
  useEffect(() => {
    SMS.isAvailableAsync().then(setCanText, () => {});
  }, []);

  const run = (fn: () => Promise<unknown>) => () =>
    void fn().then(
      () => (setMsg(null), refresh()),
      (e: Error) => setMsg(e.message),
    );

  if (error || !data)
    return (
      <Frame>
        <Text style={error ? s.error : s.muted}>{error ?? 'Loading…'}</Text>
      </Frame>
    );
  const { event, invites, isOwner } = data;

  const accepted = invites.filter((i) => i.rsvp_status === 'accepted');
  const target = event.max_spots ?? event.min_accepted_quorum;
  const header = (
    <View style={{ gap: 6, marginHorizontal: 4, marginBottom: 8 }}>
      <Text style={s.title} accessibilityRole="header">
        {event.title}
      </Text>
      <Text style={s.muted}>
        {[formatWhen(event.scheduled_at), event.location_text].filter(Boolean).join(', ')}
      </Text>
      {isOwner && (
        <Text style={s.muted}>
          {target ? `${accepted.length} of ${target} spots filled` : `${accepted.length} going`}
        </Text>
      )}
    </View>
  );

  if (!isOwner) {
    const mine = invites[0]; // RLS returns only the viewer's own invite
    return (
      <Frame>
        {header}
        {mine && (
          <StackCard tone="plain" last>
            <RsvpActions
              token={mine.invite_token}
              status={mine.rsvp_status}
              proposed={mine.proposed_times}
              keptTime={mine.kept_time}
              scheduledAt={event.scheduled_at}
              onDone={refresh}
            />
          </StackCard>
        )}
      </Frame>
    );
  }

  const bench = invites.filter((i) => i.rsvp_status === 'bench');
  const changes = invites.filter((i) => i.rsvp_status === 'time_change_requested');
  const roster = invites.filter((i) => i.rsvp_status !== 'bench');
  const openSpot =
    bench.length > 0 &&
    invites.some((i) => i.rsvp_status === 'declined') &&
    (event.max_spots == null ||
      invites.filter((i) => !['bench', 'declined'].includes(i.rsvp_status)).length <
        event.max_spots);
  const message = (i: Invite) =>
    `${event.title}\n${formatWhen(event.scheduled_at)}\nReply here: ${inviteLink(i.invite_token)}`;
  const share = (i: Invite) => void Share.share({ message: message(i) });
  // Each invite link is a private token, so every friend gets their own pre-filled text; the OS needs one tap on Send each.
  const textable = invites.filter(
    (i) => i.rsvp_status === 'invited' && isPhone(i.invitee_contact_ref),
  );
  const textAll = async () => {
    for (const i of textable) {
      const { result } = await SMS.sendSMSAsync([i.invitee_contact_ref!], message(i));
      if (result === 'cancelled') break;
    }
  };

  // A proposed time on another day needs its date; the same day only needs the clock time.
  const timeLabel = (iso: string) =>
    sameDay(new Date(iso), new Date(event.scheduled_at)) ? formatTime(iso) : formatWhen(iso);

  const person = (i: Invite) => {
    const status =
      i.rsvp_status === 'time_change_requested'
        ? `Asked for ${i.proposed_times.map(timeLabel).join(' or ')}`
        : STATUS[i.rsvp_status];
    const waiting = i.rsvp_status === 'bench'; // bench links don't work until a spot opens
    return (
      <Pressable
        key={i.id}
        disabled={waiting}
        accessibilityRole={waiting ? 'text' : 'button'}
        accessibilityLabel={`${i.invitee_display_name}, ${status}`}
        accessibilityHint={waiting ? undefined : 'Shares their invite link'}
        onPress={() => share(i)}
        style={({ pressed }) => [s.person, pressed && { opacity: 0.7 }]}
      >
        <Avatar name={i.invitee_display_name} />
        <View style={{ flex: 1 }}>
          <Text style={s.name}>{i.invitee_display_name}</Text>
          <Text style={s.status}>{status}</Text>
        </View>
      </Pressable>
    );
  };

  const textButton = canText && textable.length > 0 && (
    <Button
      label={`Text ${textable.length} invite${textable.length > 1 ? 's' : ''}`}
      kind="primary"
      onPress={() => void textAll().catch((e: Error) => setMsg(e.message))}
      style={s.grow}
    />
  );

  return (
    <Frame>
      {header}
      {msg && <Text style={s.error}>{msg}</Text>}

      <View>
        {changes.map((i) => (
          <StackCard key={i.id} tone="now">
            <View style={s.askRow}>
              <View style={{ flexShrink: 1 }}>
                <Text style={s.name}>{i.invitee_display_name} asked for</Text>
                {i.proposed_times.map((p) => (
                  <Text key={p} style={s.time}>
                    {timeLabel(p)}
                  </Text>
                ))}
              </View>
              <Text style={[s.status, { textAlign: 'right' }]}>
                Planned for{'\n'}
                {formatTime(event.scheduled_at)}
              </Text>
            </View>
            <View style={s.actions}>
              {i.proposed_times.map((p) => (
                <Button
                  key={p}
                  label={`Move to ${timeLabel(p)}`}
                  kind="primary"
                  onPress={run(() => approveTimeChange(i.id, p).then(() => setMovedTo(p)))}
                  style={s.grow}
                />
              ))}
              <Button
                label={`Keep ${formatTime(event.scheduled_at)}`}
                kind="outline"
                onPress={run(() => rejectTimeChange(i.id, event.scheduled_at))}
                style={s.grow}
              />
            </View>
            <Text style={s.status}>Moving it asks everyone else to reply again.</Text>
          </StackCard>
        ))}

        {movedTo && !changes.length && (
          <StackCard tone="done">
            <View accessibilityLiveRegion="polite">
              <Text style={s.name}>Moved to</Text>
              <Text style={s.time}>{formatWhen(movedTo)}</Text>
              <Text style={s.status}>Everyone else has been asked to reply again.</Text>
            </View>
          </StackCard>
        )}

        {openSpot && (
          <StackCard tone="now">
            <Text style={s.cardTitle}>A spot opened up</Text>
            <Text style={s.status}>
              {bench[0].invitee_display_name} is first on the bench. Invite them below.
            </Text>
          </StackCard>
        )}

        <StackCard tone="plain" last={!bench.length}>
          <View style={s.cardHead}>
            <Text style={s.cardTitle}>Primary</Text>
            <Text style={s.status}>
              {accepted.length} of {roster.length} accepted
            </Text>
          </View>
          <View style={s.people}>
            <View style={s.person}>
              <Avatar name="You" />
              <View style={{ flex: 1 }}>
                <Text style={s.name}>You</Text>
                <Text style={s.status}>Owner</Text>
              </View>
            </View>
            {roster.map(person)}
          </View>
          {!bench.length && textButton && <View style={s.actions}>{textButton}</View>}
          <Text style={s.status}>Tap someone to share their invite link.</Text>
        </StackCard>

        {bench.length > 0 && (
          <StackCard tone="next" last>
            <View style={s.cardHead}>
              <Text style={s.cardTitle}>Bench</Text>
              <Text style={s.status}>{bench.length} waiting</Text>
            </View>
            <View style={s.people}>{bench.map(person)}</View>
            <View style={s.actions}>
              <Button
                label={`Invite ${bench[0].invitee_display_name}`}
                kind="outline"
                onPress={run(() => promoteNextBench(event.id))}
                style={s.grow}
              />
              {textButton}
            </View>
          </StackCard>
        )}
      </View>

      <SaveAsSquad event={event} accepted={accepted} />
    </Frame>
  );
}

/** Journey 3: once the spots fill (or the event has passed), offer to keep these players as a squad. */
function SaveAsSquad({ event, accepted }: { event: Event; accepted: Invite[] }) {
  const s = useStyles();
  const [state, setState] = useState<'idle' | 'naming' | 'saved'>('idle');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const full = event.max_spots != null && accepted.length >= event.max_spots;
  const past = new Date(event.scheduled_at) < new Date();
  if (!accepted.length || !(full || past)) return null;
  if (state === 'saved') return <Text style={s.muted}>Saved to your squads</Text>;

  const save = async () => {
    try {
      await saveSquad(
        null,
        name,
        accepted.map((i, n) => ({
          member_user_id: i.invitee_user_id,
          display_name: i.invitee_display_name,
          contact_ref: i.invitee_contact_ref,
          default_tier: 'primary',
          sort_order: n,
        })),
      );
      setState('saved');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Card>
      <Text style={s.cardTitle}>Save these {accepted.length} players as a squad?</Text>
      {state === 'idle' ? (
        <Button label="Save" kind="primary" onPress={() => setState('naming')} />
      ) : (
        <>
          <Field
            value={name}
            onChangeText={setName}
            placeholder="e.g. Thursday Court Crew"
            accessibilityLabel="Squad name"
            autoFocus
          />
          <Button label="Save squad" kind="primary" onPress={() => void save()} />
        </>
      )}
      {error && <Text style={s.error}>{error}</Text>}
    </Card>
  );
}

const useStyles = makeStyles((t) => ({
  pad: { padding: 12, gap: 12, paddingBottom: 40 },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    minHeight: 44,
    paddingLeft: 12,
    paddingRight: 18,
    borderRadius: 22,
    backgroundColor: t.card,
  },
  title: { fontSize: 34, letterSpacing: -0.8, color: t.text, marginTop: 8 },
  muted: { fontSize: 15, color: t.muted, ...tabular },
  error: { fontSize: 14, color: t.danger },
  askRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  time: { fontSize: 34, letterSpacing: -0.8, color: t.text, ...tabular },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grow: { flexGrow: 1 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  cardTitle: { fontSize: 17, fontWeight: '500', color: t.text },
  people: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  person: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingRight: 8,
  },
  name: { fontSize: 15, fontWeight: '500', color: t.text },
  status: { fontSize: 13, color: t.text, ...tabular },
}));
