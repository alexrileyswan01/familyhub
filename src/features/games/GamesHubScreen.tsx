import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { Card, Screen, SectionHeader } from '@/components/ui';
import { IconName, IconTile } from '@/components/IconTile';
import { useAppStore } from '@/store/appStore';
import { colors, fonts, radius, spacing, type } from '@/theme';

const GAMES = [
  { route: '/games/trivia', emoji: '🧠', title: 'Family Trivia & Would You Rather', blurb: 'Fun facts, questions about your own family, and silly choices.', color: colors.sky },
  { route: '/games/memory', emoji: '🃏', title: 'Memory Match', blurb: 'Flip cards and find the festive pairs. Great for all ages.', color: colors.sage },
  { route: '/games/emoji', emoji: '😄', title: 'Emoji Guess', blurb: 'What do 🎄🎅🎁 spell? Guess the word from the emojis.', color: colors.sun },
] as const;

// Outline icons on the tiles (#75); the emoji stay inside the games themselves.
const GAME_ICON: Record<(typeof GAMES)[number]['route'], IconName> = { '/games/trivia': 'bulb-outline', '/games/memory': 'albums-outline', '/games/emoji': 'happy-outline' };

export default function GamesHubScreen() {
  const router = useRouter();
  const sessions = useAppStore((s) => s.sessions);
  const played = sessions.length;
  return (
    <Screen title="Games" subtitle="Quick, cozy games to play together">
      {played > 0 && (
        <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.primary + '22', marginBottom: spacing.md }}>
          <Text style={{ fontSize: 14 }}>🔥</Text>
          <Text style={[type.small, { color: colors.primaryDark, fontFamily: fonts.bodyBold }]}>{played} game{played > 1 ? 's' : ''} played together</Text>
        </View>
      )}
      {GAMES.map((g, i) => (
        <Card key={g.route} index={i} onPress={() => router.push(g.route)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <IconTile icon={GAME_ICON[g.route]} tint={g.color} size={64} rounded={radius.md} />
            <View style={{ flex: 1 }}>
              <Text style={type.label}>{g.title}</Text>
              <Text style={type.small}>{g.blurb}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </Card>
      ))}
      <SectionHeader title="How to play" />
      <Text style={type.body}>Play solo, or pick several players and pass the phone. Rounds take a couple of minutes. No timers and no pressure.</Text>
    </Screen>
  );
}
