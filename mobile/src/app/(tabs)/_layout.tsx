import { Redirect, Tabs } from 'expo-router';
import { backendReady } from '../../lib/social';
import { useStore } from '../../lib/store';
import { backdrop, useTheme } from '../../theme';

export default function TabsLayout() {
  const t = useTheme();
  const onboarded = useStore((s) => !!s.settings.onboarded);
  if (backendReady && !onboarded) return <Redirect href="/welcome" />;
  // Each screen draws its own header and Today / Plans switch (components/stack.tsx), so there is no tab bar.
  return (
    <Tabs tabBar={() => null} screenOptions={{ headerShown: false, sceneStyle: backdrop(t) }}>
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="plans" options={{ title: 'Plans' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
