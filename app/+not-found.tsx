import { useRouter } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Screen } from '@/components/ui';
import { spacing, type } from '@/theme';

/** Shown for any address the app doesn't know, in place of Expo's default black page. */
export default function NotFoundScreen() {
  const router = useRouter();
  return (
    <Screen scroll={false}>
      <View style={{ marginTop: spacing.lg }}>
        <Card>
          <Text style={[type.title, { marginBottom: spacing.xs }]} accessibilityRole="header">We can’t find that page</Text>
          <Text style={[type.body, { marginBottom: spacing.md }]}>The link may be old or mistyped. Your family’s calendar, gifts and games are all still on Home.</Text>
          <Button label="Go to Home" icon="home-outline" onPress={() => router.replace('/')} />
        </Card>
      </View>
    </Screen>
  );
}
