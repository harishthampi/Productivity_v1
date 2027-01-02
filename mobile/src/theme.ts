// One dark theme: black background, warm gradient cards, cream main buttons.
// Text-on-color pairs are picked for WCAG AA (≥4.5:1).
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';

const theme = {
  bg: '#000000',
  card: '#1C1C1E',
  border: 'rgba(255, 255, 255, 0.16)',
  text: '#F7F4F1',
  muted: '#A8A29C',
  inactive: '#3A3633',
  primary: '#E8E4DF', // cream: main buttons and selected options
  onPrimary: '#16120F',
  accent: '#E8976A', // small highlights on black
  afternoon: '#B0703E', // middle profile ring
  avatar: '#4A372C',
  danger: '#F87171', // only for errors and destructive account actions
  // Card gradients, top-left to bottom-right.
  now: ['#B4532B', '#6E2A20'] as const, // needs you now
  next: ['#8A5523', '#4F2F1B'] as const,
  later: ['#5A4536', '#33261F'] as const,
  plain: ['#2B2B30', '#1F1F22'] as const,
  done: ['#1D1D1F', '#18181A'] as const, // finished
};
export type Theme = typeof theme;
export type CardTone = 'now' | 'next' | 'later' | 'plain' | 'done';

export const radius = 24;

/** Screen background. */
export const backdrop = (t: Theme) => ({ backgroundColor: t.bg });
export const tabular = { fontVariant: ['tabular-nums' as const] };

export const useTheme = (): Theme => theme;

/** `const useStyles = makeStyles((t) => ({ ... }))`, then `const s = useStyles()` inside a component. */
// Same generic shape as StyleSheet.create, so style literals keep their narrow types.
type NamedStyles = Parameters<typeof StyleSheet.create>[0];
export function makeStyles<S extends NamedStyles>(fn: (t: Theme) => S & NamedStyles) {
  return () => {
    const t = useTheme();
    return useMemo(() => StyleSheet.create(fn(t)), [t]);
  };
}
