import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Field } from '@/components/ui';
import { toast } from '@/components/Toast';
import { answerSwapQuestion, askMatchQuestion, SwapQuestion, SwapQuestions, swapQuestionsFor } from '@/services/cloud';
import { colors, spacing, type } from '@/theme';

const IDEAS = ['What size are you?', 'Favorite color?', 'Anything you already have too much of?'];

/**
 * Secret questions: ask the person you drew something without giving yourself away, and answer
 * questions people asked you (you never see who asked). Shared families only. The card says "your
 * person" rather than their name, so the match stays hidden until you press and hold to peek.
 */
export function SecretQuestions({ groupId, inSwap, liveKey }: { groupId: string; inSwap: boolean; liveKey?: unknown }) {
  const [qa, setQa] = useState<SwapQuestions | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    swapQuestionsFor(groupId).then((r) => { if (r.ok) setQa(r.data); });
  }, [groupId]);
  useFocusEffect(load);
  // liveKey changes whenever this swap changes on any phone (a question or answer), so it shows up right away.
  useEffect(() => { load(); }, [liveKey, load]);

  const ask = async (text = draft) => {
    const q = text.trim();
    if (!q) return toast('Type a question first.', 'warn');
    setBusy(true);
    const r = await askMatchQuestion(groupId, q);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'warn');
    setDraft('');
    toast('Sent! They won’t know it’s from you. 🤫', 'success');
    load();
  };

  if (!qa || !inSwap) return null;

  return (
    <>
      {qa.inbox.length > 0 && (
        <Card style={{ marginTop: spacing.md }}>
          <Text style={type.label}>Questions for you 🎁</Text>
          <Text style={[type.small, { marginBottom: spacing.sm }]}>Someone who’s buying for you asked. Answering helps them pick!</Text>
          {qa.inbox.map((q) => <InboxRow key={q.id} q={q} onSaved={load} />)}
        </Card>
      )}

      <Card style={{ marginTop: spacing.md }}>
        <Text style={type.label}>Ask your person a secret question</Text>
        <Text style={[type.small, { marginBottom: spacing.sm }]}>They’ll see the question, but not who asked.</Text>
        {qa.asked.map((q) => (
          <View key={q.id} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text textBreakStrategy="simple" style={type.body}>“{q.question}”</Text>
            <Text textBreakStrategy="simple" style={[type.small, q.answer ? { color: colors.text } : null]}>
              {q.answer ? `↳ ${q.answer}` : 'Waiting for an answer…'}
            </Text>
          </View>
        ))}
        {qa.asked.length === 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: spacing.sm }}>
            {IDEAS.map((i) => <Button key={i} small variant="secondary" label={i} onPress={() => setDraft(i)} />)}
          </View>
        )}
        <Field label="Your question" value={draft} onChangeText={setDraft} placeholder="What size are you?" maxLength={200}
          returnKeyType="send" onSubmitEditing={() => ask()} style={{ marginTop: spacing.sm }} />
        <Button label={busy ? 'Sending…' : 'Ask secretly'} icon="chatbubble-ellipses-outline" onPress={() => ask()} disabled={busy || !draft.trim()} />
      </Card>
    </>
  );
}

function InboxRow({ q, onSaved }: { q: SwapQuestion; onSaved: () => void }) {
  const [text, setText] = useState(q.answer ?? '');
  const [editing, setEditing] = useState(!q.answer);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!text.trim()) return toast('Type an answer first.', 'warn');
    setBusy(true);
    const r = await answerSwapQuestion(q.id, text.trim());
    setBusy(false);
    if (!r.ok) return toast(r.error, 'warn');
    setEditing(false);
    toast('Answer sent. 🎁', 'success');
    onSaved();
  };

  return (
    <View style={{ paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Text textBreakStrategy="simple" style={type.body}>“{q.question}”</Text>
      {editing ? (
        <>
          <Field label="Your answer" value={text} onChangeText={setText} maxLength={300} returnKeyType="send" onSubmitEditing={save} />
          <Button small label={busy ? 'Sending…' : 'Send answer'} onPress={save} disabled={busy} />
        </>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text textBreakStrategy="simple" style={[type.small, { color: colors.text, flex: 1 }]}>↳ {q.answer}</Text>
          <Button small variant="ghost" label="Edit" onPress={() => setEditing(true)} />
        </View>
      )}
    </View>
  );
}
