import { type ReactNode } from 'react';
import {
  Pressable,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { makeStyles, radius, useTheme } from '../theme';

export const formatWhen = (d: Date | string) =>
  new Date(d).toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

export const formatTime = (d: Date | string) =>
  new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// ─── Button ───
type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'; // outline: on gradient cards
  selected?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Button({
  label,
  onPress,
  kind = 'secondary',
  selected,
  disabled,
  style,
  accessibilityLabel,
}: ButtonProps) {
  const s = useStyles();
  const filled = kind === 'primary' || selected;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        filled && s.btnFilled,
        kind === 'outline' && s.btnOutline,
        kind === 'ghost' && s.btnGhost,
        kind === 'danger' && s.btnDanger,
        (pressed || disabled) && { opacity: pressed ? 0.75 : 0.5 },
        pressed && { transform: [{ scale: 0.98 }] },
        style,
      ]}
    >
      <Text
        style={[
          s.btnText,
          filled && s.btnTextFilled,
          kind === 'ghost' && s.btnTextGhost,
          kind === 'danger' && s.btnTextDanger,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// ─── Layout pieces ───
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const s = useStyles();
  return <View style={[s.card, style]}>{children}</View>;
}

export function Label({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <Text style={s.label}>{children}</Text>;
}

export function Field(props: TextInputProps) {
  const s = useStyles();
  const t = useTheme();
  return <TextInput placeholderTextColor={t.muted} {...props} style={[s.input, props.style]} />;
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const t = useTheme();
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '•';
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: t.avatar,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: t.text, fontWeight: '600', fontSize: size * 0.4 }}>{initials}</Text>
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  btn: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: 'rgba(255, 255, 255, 0.13)', // visible on black and on every card
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnFilled: { backgroundColor: t.primary, borderColor: t.primary },
  btnOutline: { backgroundColor: 'transparent', borderColor: 'rgba(255, 255, 255, 0.45)' },
  btnGhost: { backgroundColor: 'transparent', borderColor: 'transparent' },
  btnDanger: { borderColor: t.danger },
  btnText: { fontSize: 16, fontWeight: '600', color: t.text },
  btnTextFilled: { color: t.onPrimary },
  btnTextGhost: { color: t.muted, fontWeight: '500' },
  btnTextDanger: { color: t.danger },
  card: {
    borderRadius: radius,
    backgroundColor: t.card,
    padding: 16,
    gap: 12,
  },
  label: { fontSize: 14, fontWeight: '500', color: t.muted },
  input: {
    fontSize: 17,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: t.border,
    backgroundColor: t.card,
    color: t.text,
  },
}));
