// The stacked-card look: gradient cards that overlap, and the header used by the main screens.
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { type ReactNode } from 'react';
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { makeStyles, useTheme, type CardTone } from '../theme';
import { Avatar } from './ui';

// SF Symbols on iOS, Material Symbols on Android and web.
const ICONS = {
  add: { ios: 'plus', android: 'add', web: 'add' },
  back: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
  forward: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  up: { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' },
  down: { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  flag: { ios: 'flag', android: 'flag', web: 'flag' },
} satisfies Record<string, SymbolViewProps['name']>;
export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 18,
  color,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const t = useTheme();
  return <SymbolView name={ICONS[name]} size={size} tintColor={color ?? t.text} />;
}

const OVERLAP = 24;
const DIAGONAL = { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } };

/** A gradient card. Unless it is `last`, the next card in the stack slides over its bottom edge. */
export function StackCard({
  tone,
  last,
  children,
  style,
}: {
  tone: CardTone;
  last?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const s = useStyles();
  const t = useTheme();
  return (
    <LinearGradient colors={t[tone]} {...DIAGONAL} style={[s.card, !last && s.under, style]}>
      {children}
    </LinearGradient>
  );
}

export function RoundButton({
  icon,
  label,
  onPress,
  kind = 'dark',
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  kind?: 'dark' | 'light' | 'outline';
}) {
  const s = useStyles();
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        s.round,
        kind === 'light' && { backgroundColor: t.primary },
        kind === 'outline' && s.roundOutline,
        pressed && { opacity: 0.7 },
      ]}
    >
      <Icon name={icon} color={kind === 'light' ? t.onPrimary : t.text} />
    </Pressable>
  );
}

/** Opens Profile. */
export function ProfileButton({ name }: { name: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Profile"
      onPress={() => router.navigate('/profile')}
    >
      <Avatar name={name} size={44} />
    </Pressable>
  );
}

/** Today / Plans switch plus the add button. Replaces a bottom tab bar. */
export function TopNav({
  active,
  onAdd,
  addLabel,
}: {
  active?: 'today' | 'plans';
  onAdd: () => void;
  addLabel: string;
}) {
  const s = useStyles();
  const t = useTheme();
  const tab = (key: 'today' | 'plans', label: string, href: '/' | '/plans') => {
    const on = active === key;
    return (
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        onPress={() => router.navigate(href)}
        style={{ flex: 1 }}
      >
        <LinearGradient colors={on ? t.now : [t.card, t.card]} {...DIAGONAL} style={s.tab}>
          <Text style={s.tabText}>{label}</Text>
        </LinearGradient>
      </Pressable>
    );
  };
  return (
    <View style={s.nav}>
      <View style={s.tabs} accessibilityRole="tablist">
        {tab('today', 'Today', '/')}
        {tab('plans', 'Plans', '/plans')}
      </View>
      <RoundButton icon="add" label={addLabel} kind="light" onPress={onAdd} />
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  card: {
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 16,
    gap: 12,
  },
  under: { marginBottom: -OVERLAP, paddingBottom: 16 + OVERLAP },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: t.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundOutline: { backgroundColor: 'transparent', borderWidth: 1, borderColor: t.border },
  nav: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  tabs: { flex: 1, flexDirection: 'row', gap: 8 },
  tab: { minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontSize: 15, fontWeight: '500', color: t.text },
}));
