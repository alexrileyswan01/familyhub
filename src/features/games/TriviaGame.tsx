import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Button, Card, Screen, Segmented } from '@/components/ui';
import { haptics } from '@/services/haptics';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, radius, spacing, touch, type, tabular } from '@/theme';
import { PlayerPicker, Scoreboard, TurnBanner } from './PlayerPicker';
import { familyQuestions, TRIVIA, TriviaQ, WOULD_YOU_RATHER } from './prompts';

type Mode = 'trivia' | 'wyr';
const ROUNDS = 8;
const shuffle = <T,>(a: T[]) => [...a].sort(() => Math.random() - 0.5);

export default function TriviaGame() {
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const recordSession = useAppStore((s) => s.recordSession);
  const [mode, setMode] = useState<Mode>('trivia');
  const [playerIds, setPlayerIds] = useState<string[]>(me ? [me.id] : []);
  const [started, setStarted] = useState(false);
  const [round, setRound] = useState(0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [picked, setPicked] = useState<number | null>(null);
  const [startedAt, setStartedAt] = useState(new Date().toISOString());

  // Shuffled once when a game starts. (Re-shuffling on every render made the question change the
  // moment you tapped an answer.)
  const [questions, setQuestions] = useState<TriviaQ[]>([]);
  const [wyr, setWyr] = useState<string[][]>([]);
  const begin = () => {
    setQuestions(shuffle([...familyQuestions(members), ...shuffle(TRIVIA)]).slice(0, ROUNDS));
    setWyr(shuffle(WOULD_YOU_RATHER).slice(0, ROUNDS) as string[][]);
    setRound(0); setScores({}); setPicked(null); setStartedAt(new Date().toISOString());
    setStarted(true);
  };
  const players = playerIds.map((id) => members.find((m) => m.id === id)!).filter(Boolean);
  const current = players[round % Math.max(players.length, 1)];
  const finished = round >= ROUNDS;

  const next = () => {
    setPicked(null);
    const r = round + 1;
    setRound(r);
    if (r >= ROUNDS) recordSession({ kind: mode === 'trivia' ? 'trivia' : 'would-you-rather', playerIds, scores, startedAt, finishedAt: new Date().toISOString() });
  };

  const answer = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    if (mode === 'trivia') {
      const correct = questions[round].answer === i;
      correct ? haptics.success() : haptics.warn();
      if (correct && current) setScores((s) => ({ ...s, [current.id]: (s[current.id] ?? 0) + 1 }));
    } else {
      haptics.select();
      if (current) setScores((s) => ({ ...s, [current.id]: (s[current.id] ?? 0) + 1 })); // everyone scores for playing!
    }
  };

  const restart = () => { setRound(0); setScores({}); setPicked(null); setStarted(false); };

  if (!started) {
    return (
      <Screen edges={[]}>
        <Segmented value={mode} onChange={setMode} options={[{ id: 'trivia', label: '🧠 Trivia' }, { id: 'wyr', label: '🤔 Would you rather' }]} />
        <PlayerPicker selected={playerIds} onChange={setPlayerIds} onStart={begin}
          intro={mode === 'trivia' ? `${ROUNDS} quick questions, including a few about your own family. Players take turns.` : 'Pick one, then explain why! There are no wrong answers, just good stories.'} />
      </Screen>
    );
  }

  if (finished) {
    return (
      <Screen edges={[]}>
        <Scoreboard players={players} scores={scores} title={mode === 'wyr' ? 'What a fun bunch of choices! 🤗' : undefined} />
        <Button label="Play again" icon="refresh" onPress={restart} />
      </Screen>
    );
  }

  return (
    <Screen edges={[]}>
      <Text style={[type.small, tabular, { marginBottom: spacing.sm }]}>Round {round + 1} of {ROUNDS}</Text>
      {players.length > 1 && <TurnBanner player={current} />}
      {mode === 'trivia' ? (
        <Animated.View key={round} entering={FadeIn}>
          <Card><Text style={[type.h2, { fontSize: 22 }]}>{questions[round].q}</Text></Card>
          {questions[round].options.map((o, i) => {
            const isAnswer = i === questions[round].answer;
            const bg = picked === null ? colors.surface : isAnswer ? colors.sage : picked === i ? colors.primary : colors.surface;
            return (
              <Pressable key={o} onPress={() => answer(i)} accessibilityRole="button" accessibilityLabel={o}
                style={{ minHeight: touch + 8, backgroundColor: bg, borderRadius: radius.md, borderCurve: 'continuous', padding: spacing.md, marginBottom: spacing.sm, justifyContent: 'center', borderWidth: 1.5, borderColor: picked !== null && (isAnswer || picked === i) ? bg : colors.border }}>
                <Text style={{ fontSize: 18, fontFamily: fonts.semibold, color: picked !== null && isAnswer ? colors.white : picked === i ? colors.onPrimary : colors.text }}>{o}</Text>
              </Pressable>
            );
          })}
          {picked !== null && (
            <Animated.View entering={FadeIn.duration(180)}>
              <Text style={[type.h2, { textAlign: 'center', marginVertical: spacing.sm }]}>
                {picked === questions[round].answer ? '🎉 Nice one!' : `So close! It’s ${questions[round].options[questions[round].answer]}.`}
              </Text>
              {questions[round].fun && <Text style={[type.small, { textAlign: 'center' }]}>{questions[round].fun}</Text>}
            </Animated.View>
          )}
        </Animated.View>
      ) : (
        <Animated.View key={round} entering={FadeIn}>
          <Text style={[type.title, { textAlign: 'center', marginBottom: spacing.md }]}>Would you rather…</Text>
          {wyr[round].map((o, i) => (
            <Pressable key={o} onPress={() => answer(i)} accessibilityRole="button"
              style={{ minHeight: 110, backgroundColor: picked === i ? colors.primary : i === 0 ? colors.sky : colors.sun, borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.md, justifyContent: 'center', opacity: picked !== null && picked !== i ? 0.5 : 1 }}>
              <Text style={{ fontSize: 22, fontFamily: fonts.bodyBold, textAlign: 'center', color: picked === i ? colors.onPrimary : '#1F2A44' }}>{o}</Text>
            </Pressable>
          ))}
          {picked !== null && <Text style={[type.body, { textAlign: 'center' }]}>Great pick! Now tell everyone why. 🗣️</Text>}
        </Animated.View>
      )}
      <View style={{ marginTop: spacing.md }}>
        <Button label={round === ROUNDS - 1 ? 'See results' : 'Next'} icon="arrow-forward" onPress={next} disabled={picked === null} />
      </View>
    </Screen>
  );
}
