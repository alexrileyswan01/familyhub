import React from 'react';
import { Text, View } from 'react-native';
import { Avatar, Button, Card, Chip, ChipRow } from '@/components/ui';
import { useFamilyMembers } from '@/store/appStore';
import { spacing, type, tabular } from '@/theme';
import type { User } from '@/types/models';

/** Pass-and-play setup shared by all games. */
export function PlayerPicker({ selected, onChange, onStart, intro }: {
  selected: string[]; onChange: (ids: string[]) => void; onStart: () => void; intro: string;
}) {
  const members = useFamilyMembers();
  return (
    <Card>
      <Text style={[type.body, { marginBottom: spacing.md }]}>{intro}</Text>
      <Text style={[type.label, { marginBottom: 6 }]}>Who’s playing? (pass the phone around)</Text>
      <ChipRow>{members.map((m) => (
        <Chip key={m.id} label={`${m.avatarEmoji} ${m.name}`} selected={selected.includes(m.id)}
          onPress={() => onChange(selected.includes(m.id) ? selected.filter((x) => x !== m.id) : [...selected, m.id])} />
      ))}</ChipRow>
      <Button label={selected.length <= 1 ? 'Play solo' : `Start with ${selected.length} players`} icon="play" onPress={onStart} disabled={selected.length === 0} />
    </Card>
  );
}

export function TurnBanner({ player }: { player?: User }) {
  if (!player) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md }}>
      <Avatar user={player} size={36} />
      <Text style={type.h2}>{player.name}’s turn</Text>
    </View>
  );
}

export function Scoreboard({ players, scores, title = 'Great game, everyone! 🎉' }: { players: User[]; scores: Record<string, number>; title?: string }) {
  const sorted = [...players].sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0));
  return (
    <Card>
      <Text style={[type.h2, { marginBottom: spacing.md }]}>{title}</Text>
      {sorted.map((p) => (
        <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm }}>
          <Avatar user={p} size={36} />
          <Text style={[type.label, { flex: 1 }]}>{p.name}</Text>
          <Text style={[type.h2, tabular]}>{'⭐'.repeat(Math.min(scores[p.id] ?? 0, 5))} {scores[p.id] ?? 0}</Text>
        </View>
      ))}
      <Text style={[type.small, { marginTop: spacing.sm }]}>Everybody who played gets a high five. ✋</Text>
    </Card>
  );
}
