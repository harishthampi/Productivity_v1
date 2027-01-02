import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { respond, type RsvpStatus } from '../lib/social';
import { DateTimeField } from './DateTimeField';
import { Button, formatTime, formatWhen } from './ui';
import { radius, useTheme } from '../theme';

/** Accept / Decline / Request Time Change for one invite token. Used in the app and on the web page. */
export function RsvpActions({
  token,
  status,
  proposed,
  keptTime,
  scheduledAt,
  host,
  onDone,
}: {
  token: string;
  status: RsvpStatus;
  proposed: string[];
  keptTime: string | null;
  scheduledAt: string;
  host?: string;
  onDone: () => void;
}) {
  const t = useTheme();
  const [picking, setPicking] = useState(false);
  const base = new Date(scheduledAt).getTime() + 60 * 60_000;
  const [slots, setSlots] = useState<Date[]>([new Date(base)]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (s: 'accepted' | 'declined' | 'time_change_requested', times: Date[] = []) => {
    setBusy(true);
    setError(null);
    try {
      await respond(token, s, times);
      setPicking(false);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const answers: Partial<Record<RsvpStatus, { title: string; detail?: string }>> = {
    accepted: { title: 'You’re going' },
    declined: { title: 'You declined' },
    time_change_requested: {
      title: `Waiting for ${host ?? 'the host'}`,
      detail:
        `You asked for ${proposed.map((p) => formatWhen(p)).join(' or ')}.` +
        (Platform.OS === 'web' ? ' Refresh this page later to see the answer.' : ''),
    },
  };
  const answer = answers[status];
  // The host turned down a time request, and the event is still at the time they kept.
  const kept =
    status === 'invited' && !!keptTime && Date.parse(keptTime) === Date.parse(scheduledAt);
  const banner = kept
    ? {
        title: `${host ?? 'The host'} kept ${formatTime(scheduledAt)}`,
        detail: 'The time you asked for didn’t work out. Can you still make it?',
      }
    : answer;

  return (
    <View style={{ gap: 12 }}>
      {!picking && banner && (
        <View
          accessibilityLiveRegion="polite"
          style={{ gap: 4, padding: 16, borderRadius: radius, backgroundColor: t.card }}
        >
          <Text style={{ fontSize: 20, fontWeight: '500', color: t.text }}>{banner.title}</Text>
          {!!banner.detail && <Text style={{ fontSize: 15, color: t.muted }}>{banner.detail}</Text>}
        </View>
      )}
      {!picking ? (
        answer ? (
          // Already answered: the status leads, and changing it is a quieter option.
          <>
            {status !== 'accepted' && (
              <Button
                label={
                  status === 'declined'
                    ? 'I can make it after all'
                    : `${formatTime(scheduledAt)} works after all`
                }
                onPress={() => !busy && send('accepted')}
              />
            )}
            <Button label="Ask for another time" onPress={() => setPicking(true)} />
            {status !== 'declined' && (
              <Button label="I can’t make it" onPress={() => !busy && send('declined')} />
            )}
          </>
        ) : (
          <>
            {!kept && (
              <Text style={{ fontSize: 16, color: t.muted }}>You haven’t answered yet.</Text>
            )}
            <Button label="Accept" kind="primary" onPress={() => !busy && send('accepted')} />
            <Button label="Decline" onPress={() => !busy && send('declined')} />
            <Button label="Request time change" onPress={() => setPicking(true)} />
          </>
        )
      ) : (
        <>
          <Text style={{ fontSize: 16, fontWeight: '600', color: t.text }}>Suggest 1–2 times</Text>
          {slots.map((d, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <DateTimeField
                value={d}
                onChange={(nd) => setSlots(slots.map((x, j) => (j === i ? nd : x)))}
              />
              {slots.length > 1 && (
                <Button
                  label="Remove"
                  kind="ghost"
                  accessibilityLabel={`Remove time ${i + 1}`}
                  onPress={() => setSlots(slots.filter((_, j) => j !== i))}
                />
              )}
            </View>
          ))}
          {slots.length < 2 && (
            <Button
              label="Add another time"
              onPress={() => setSlots([...slots, new Date(base + 60 * 60_000)])}
            />
          )}
          <Button
            label="Send"
            kind="primary"
            onPress={() => !busy && send('time_change_requested', slots)}
          />
          <Button label="Back" onPress={() => setPicking(false)} />
        </>
      )}
      {error && <Text style={{ color: t.danger }}>{error}</Text>}
    </View>
  );
}
