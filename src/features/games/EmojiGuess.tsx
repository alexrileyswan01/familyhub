import React, { useState } from 'react';
import { Text } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Button, Card, Field, Screen } from '@/components/ui';
import { haptics } from '@/services/haptics';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';
import { PlayerPicker, Scoreboard, TurnBanner } from './PlayerPicker';
import { EMOJI_PUZZLES, normalize } from './prompts';

const ROUNDS = 6;

export default function EmojiGuess() {
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const recordSession = useAppStore((s) => s.recordSession);
  const [playerIds, setPlayerIds] = useState<string[]>(me ? [me.id] : []);
  const [started, setStarted] = useState(false);
  const [round, setRound] = useState(0);
  const [guess, setGuess] = useState('');
  const [hint, setHint] = useState(false);
  const [result, setResult] = useState<'right' | 'reveal' | null>(null);
  const [wrongTry, setWrongTry] = useState(false);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [startedAt, setStartedAt] = useState('');

  // Picked once per game when it starts, so nothing reshuffles mid-round.
  const [puzzles, setPuzzles] = useState(() => [...EMOJI_PUZZLES].sort(() => Math.random() - 0.5).slice(0, ROUNDS));
  const players = playerIds.map((id) => members.find((m) => m.id === id)!).filter(Boolean);
  const current = players[round % Math.max(players.length, 1)];
  const p = puzzles[round];

  const check = () => {
    if (normalize(guess) === normalize(p.answer)) {
      haptics.success();
      setResult('right');
      if (current) setScores((s) => ({ ...s, [current.id]: (s[current.id] ?? 0) + (hint ? 1 : 2) }));
    } else {
      haptics.warn();
      setWrongTry(true);
    }
  };

  const next = () => {
    const r = round + 1;
    setRound(r); setGuess(''); setHint(false); setResult(null); setWrongTry(false);
    if (r >= ROUNDS) recordSession({ kind: 'emoji', playerIds, scores, startedAt, finishedAt: new Date().toISOString() });
  };

  if (!started) {
    return (
      <Screen edges={[]}>
        <PlayerPicker selected={playerIds} onChange={setPlayerIds} onStart={() => { setPuzzles([...EMOJI_PUZZLES].sort(() => Math.random() - 0.5).slice(0, ROUNDS)); setStarted(true); setRound(0); setScores({}); setStartedAt(new Date().toISOString()); }}
          intro="Guess the word or phrase from the emojis. 2 stars without a hint, 1 star with one." />
      </Screen>
    );
  }

  if (round >= ROUNDS) {
    return (
      <Screen edges={[]}>
        <Scoreboard players={players} scores={scores} />
        <Button label="Play again" icon="refresh" onPress={() => setStarted(false)} />
      </Screen>
    );
  }

  return (
    <Screen edges={[]}>
      <Text style={[type.small, { marginBottom: spacing.sm }]}>Puzzle {round + 1} of {ROUNDS} · {p.category}</Text>
      {players.length > 1 && <TurnBanner player={current} />}
      <Card style={{ alignItems: 'center', paddingVertical: spacing.xxl }}>
        <Animated.Text key={round} entering={FadeIn.duration(200)} style={{ fontSize: 64 }}>{p.emoji}</Animated.Text>
      </Card>
      {result ? (
        <Animated.View entering={FadeIn}>
          <Text style={[type.title, { textAlign: 'center', marginVertical: spacing.md }]}>
            {result === 'right' ? '🎉 You got it!' : `It was “${p.answer}”`}
          </Text>
          <Button label={round === ROUNDS - 1 ? 'See results' : 'Next puzzle'} icon="arrow-forward" onPress={next} />
        </Animated.View>
      ) : (
        <>
          <Field label="Your guess" value={guess} onChangeText={(t) => { setGuess(t); setWrongTry(false); }} placeholder="Type it here" autoCapitalize="none" autoCorrect={false} onSubmitEditing={check} returnKeyType="done"
            error={wrongTry ? 'Not quite. Try again, or peek at the hint!' : undefined} />
          {hint && <Text style={[type.body, { color: colors.primaryDark, marginBottom: spacing.md }]}>💡 {p.hint}</Text>}
          <Button label="Check" onPress={check} disabled={!guess.trim()} />
          {!hint && <Button label="Show a hint" variant="ghost" onPress={() => setHint(true)} />}
          <Button label="Reveal answer" variant="ghost" onPress={() => setResult('reveal')} />
        </>
      )}
    </Screen>
  );
}
