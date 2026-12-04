import React, { useEffect, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Button, Chip, ChipRow, Screen } from '@/components/ui';
import { haptics } from '@/services/haptics';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, radius, spacing, type, tabular } from '@/theme';
import { PlayerPicker, Scoreboard, TurnBanner } from './PlayerPicker';
import { MEMORY_DECKS } from './prompts';

type Deck = keyof typeof MEMORY_DECKS;
interface CardT { id: number; face: string; matched: boolean }

const buildDeck = (deck: Deck, pairs: number): CardT[] =>
  [...MEMORY_DECKS[deck].slice(0, pairs), ...MEMORY_DECKS[deck].slice(0, pairs)]
    .sort(() => Math.random() - 0.5).map((face, id) => ({ id, face, matched: false }));

function FlipCard({ card, flipped, size, onPress }: { card: CardT; flipped: boolean; size: number; onPress: () => void }) {
  const v = useSharedValue(0);
  useEffect(() => { v.value = withTiming(flipped || card.matched ? 1 : 0, { duration: 260 }); }, [flipped, card.matched, v]);
  const front = useAnimatedStyle(() => ({ transform: [{ perspective: 600 }, { rotateY: `${interpolate(v.value, [0, 1], [180, 360])}deg` }], opacity: v.value > 0.5 ? 1 : 0 }));
  const back = useAnimatedStyle(() => ({ transform: [{ perspective: 600 }, { rotateY: `${interpolate(v.value, [0, 1], [0, 180])}deg` }], opacity: v.value > 0.5 ? 0 : 1 }));
  const base = { position: 'absolute' as const, width: size, height: size, borderRadius: radius.md, alignItems: 'center' as const, justifyContent: 'center' as const, backfaceVisibility: 'hidden' as const };
  return (
    <Pressable onPress={onPress} disabled={flipped || card.matched} accessibilityRole="button"
      accessibilityLabel={flipped || card.matched ? card.face : 'Hidden card'} style={{ width: size, height: size, margin: 4 }}>
      <Animated.View style={[base, { backgroundColor: colors.primary }, back]}><Text style={{ fontSize: size * 0.4 }}>🏡</Text></Animated.View>
      <Animated.View style={[base, { backgroundColor: card.matched ? colors.sage : colors.surface, borderWidth: 2, borderColor: colors.border }, front]}>
        <Text style={{ fontSize: size * 0.5 }}>{card.face}</Text>
      </Animated.View>
    </Pressable>
  );
}

export default function MemoryMatch() {
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const recordSession = useAppStore((s) => s.recordSession);
  const { width } = useWindowDimensions();
  const [deckName, setDeckName] = useState<Deck>('Holiday');
  const [pairs, setPairs] = useState(6);
  const [playerIds, setPlayerIds] = useState<string[]>(me ? [me.id] : []);
  const [cards, setCards] = useState<CardT[] | null>(null);
  const [open, setOpen] = useState<number[]>([]);
  const [turn, setTurn] = useState(0);
  const [moves, setMoves] = useState(0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [startedAt, setStartedAt] = useState('');

  const players = playerIds.map((id) => members.find((m) => m.id === id)!).filter(Boolean);
  const current = players[turn % Math.max(players.length, 1)];
  const cols = 4;
  const size = Math.min(84, (width - spacing.lg * 2 - cols * 8) / cols);
  const done = cards?.every((c) => c.matched);

  useEffect(() => {
    if (done && cards) recordSession({ kind: 'memory', playerIds, scores, startedAt, finishedAt: new Date().toISOString() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const start = () => { setCards(buildDeck(deckName, pairs)); setOpen([]); setTurn(0); setMoves(0); setScores({}); setStartedAt(new Date().toISOString()); };

  const flip = (id: number) => {
    if (!cards || open.length === 2) return;
    haptics.tap();
    const nextOpen = [...open, id];
    setOpen(nextOpen);
    if (nextOpen.length < 2) return;
    setMoves((m) => m + 1);
    const [a, b] = nextOpen.map((i) => cards.find((c) => c.id === i)!);
    if (a.face === b.face) {
      haptics.success();
      setTimeout(() => {
        setCards((cs) => cs!.map((c) => (c.id === a.id || c.id === b.id ? { ...c, matched: true } : c)));
        if (current) setScores((s) => ({ ...s, [current.id]: (s[current.id] ?? 0) + 1 }));
        setOpen([]); // matched → same player goes again
      }, 350);
    } else {
      setTimeout(() => { setOpen([]); setTurn((t) => t + 1); }, 900); // gentle pause to remember
    }
  };

  if (!cards) {
    return (
      <Screen edges={[]}>
        <Text style={[type.label, { marginBottom: 6 }]}>Card theme</Text>
        <ChipRow>{(Object.keys(MEMORY_DECKS) as Deck[]).map((d) => <Chip key={d} label={d} selected={deckName === d} onPress={() => setDeckName(d)} />)}</ChipRow>
        <Text style={[type.label, { marginBottom: 6 }]}>Size</Text>
        <ChipRow>
          <Chip label="Little ones (4 pairs)" selected={pairs === 4} onPress={() => setPairs(4)} />
          <Chip label="Classic (6 pairs)" selected={pairs === 6} onPress={() => setPairs(6)} />
          <Chip label="Big (8 pairs)" selected={pairs === 8} onPress={() => setPairs(8)} />
        </ChipRow>
        <PlayerPicker selected={playerIds} onChange={setPlayerIds} onStart={start} intro="Flip two cards to find a match. Find one and you go again!" />
      </Screen>
    );
  }

  return (
    <Screen edges={[]}>
      {done ? (
        <>
          {players.length > 1 ? <Scoreboard players={players} scores={scores} /> : <Text style={[type.title, { textAlign: 'center', marginVertical: spacing.lg }]}>🎉 All matched in {moves} moves!</Text>}
          <Button label="Play again" icon="refresh" onPress={start} />
          <Button label="Change settings" variant="ghost" onPress={() => setCards(null)} />
        </>
      ) : (
        <>
          {players.length > 1 ? <TurnBanner player={current} /> : <Text style={[type.small, tabular, { marginBottom: spacing.md }]}>Moves: {moves}</Text>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
            {cards.map((c) => <FlipCard key={c.id} card={c} size={size} flipped={open.includes(c.id)} onPress={() => flip(c.id)} />)}
          </View>
        </>
      )}
    </Screen>
  );
}
