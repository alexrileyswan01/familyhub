import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass, IconButton, useKeyboardHeight } from '@/components/ui';
import { toast } from '@/components/Toast';
import { buildAgenda } from '@/features/calendar-reminders/agenda';
import { haptics } from '@/services/haptics';
import { isMockLLM, llm } from '@/services/llmService';
import { scheduleReminder } from '@/services/notificationService';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, glassTint, radius, scheme, spacing, touch, type } from '@/theme';
import type { AssistantAction, ChatMessage } from '@/types/models';

const SUGGESTIONS = [
  'Gift ideas for Grandma under $40',
  'Remind me to wrap presents Friday at 8pm',
  'How do I start a gift swap?',
  'What’s coming up?',
  'Set up a holiday gift swap',
];

/** Release builds without an AI service: no pretend "demo brain", just a friendly note and a disabled box. */
const helperOff = isMockLLM && !__DEV__;

export default function AssistantScreen() {
  const router = useRouter();
  const me = useCurrentUser();
  const keyboard = useKeyboardHeight();
  const insets = useSafeAreaInsets();
  const members = useFamilyMembers();
  const events = useAppStore((s) => s.events);
  const messages = useAppStore((s) => s.messages);
  const { appendMessage, updateMessage, clearChat, addReminder, updateReminder, addEvent, addGroup, addIdea } = useAppStore();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Set<string>>(new Set());
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const inputRef = useRef<TextInput>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const ctx = useMemo(() => ({
    userName: me?.name ?? 'there',
    members: members.map((m) => ({ id: m.id, name: m.name, relationship: m.relationship, interests: m.interests })),
    upcoming: buildAgenda(events, members, new Date(), 60).slice(0, 6).map((e) => ({ title: e.title, start: e.start })),
  }), [me?.name, members, events]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy || helperOff) return;
    haptics.tap();
    setInput('');
    setBusy(true);
    appendMessage({ role: 'user', text: q });
    const replyId = appendMessage({ role: 'assistant', text: '', streaming: true });
    abortRef.current = new AbortController();
    try {
      const history = useAppStore.getState().messages.filter((m) => m.id !== replyId);
      const reply = await llm.stream(history, ctx, (partial) => updateMessage(replyId, { text: partial }), abortRef.current.signal);
      updateMessage(replyId, { text: reply.text, actions: reply.actions, streaming: false });
    } catch (e) {
      updateMessage(replyId, { text: 'Hmm, I couldn’t reach my brain just now. 🧠💤 Please try again in a moment.', streaming: false });
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (msgId: string, a: AssistantAction, idx: number) => {
    const key = `${msgId}:${idx}`;
    if (done.has(key)) return;
    haptics.success();
    switch (a.type) {
      case 'create_reminder': {
        const r = addReminder({ title: a.title, dueAt: a.dueAt, recurrence: 'none', shared: true, completed: false });
        const s = await scheduleReminder(r);
        if (s.ok) updateReminder(r.id, { notificationId: s.id });
        toast('Reminder added 🔔', 'success'); break;
      }
      case 'create_event': addEvent({ title: a.title, start: a.start, kind: a.kind, allDay: a.kind !== 'event', assignedMemberIds: [] }); toast('Added to the calendar 📅', 'success'); break;
      case 'create_gift_group': {
        const g = addGroup({ name: a.name, occasion: a.occasion, emoji: a.occasion === 'exchange' ? '🎁' : a.occasion === 'birthday' ? '🎂' : '🎄',
          memberIds: members.map((m) => m.id), recipientIds: [],
          exchange: a.occasion === 'exchange' ? { participantIds: members.map((m) => m.id), exclusionPairs: [] } : undefined });
        router.push(a.occasion === 'exchange' ? `/shuffle/${g.id}` : `/gifting/${g.id}`); break;
      }
      case 'add_gift_idea': addIdea({ title: a.title, forMemberId: a.forMemberId ?? me?.id ?? '', priceMax: a.priceMax, priority: 'medium', purchased: false }); toast('Saved to their wishlist 💝', 'success'); break;
      case 'navigate': router.push(a.route as never); return; // navigation can be repeated
    }
    setDone((d) => new Set(d).add(key));
  };

  // Quick follow-ups under the last reply (Merrily board): short label, fuller question sent to the helper.
  const someoneElse = members.find((m) => m.id !== me?.id)?.name?.split(' ')[0];
  const followUps = [
    { label: 'Pick a game', ask: 'Pick a game for us to play' },
    someoneElse ? { label: `Gift ideas for ${someoneElse}`, ask: `Gift ideas for ${someoneElse}` } : { label: 'Gift ideas', ask: 'Gift ideas for the family' },
    { label: 'Remind me Friday', ask: 'Remind me about this on Friday' },
  ];
  const last = messages[messages.length - 1];
  const showFollowUps = !busy && last?.role === 'assistant' && !last.streaming;

  const actionLabel = (a: AssistantAction) => ({
    create_reminder: () => `🔔 Add reminder`,
    create_event: () => `📅 Add to calendar`,
    create_gift_group: () => `🎁 Create group`,
    add_gift_idea: () => `💝 Save “${a.type === 'add_gift_idea' ? a.title : ''}”`,
    navigate: () => `→ ${a.type === 'navigate' ? a.label : ''}`,
  })[a.type]();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: spacing.sm, paddingBottom: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Text style={type.title} accessibilityRole="header">Helper</Text>
          <Text style={type.small}>Ask about plans, gifts and to-dos</Text>
          {isMockLLM && __DEV__ && <Text style={[type.small, { fontSize: 12 }]}>Dev build: offline demo replies (EXPO_PUBLIC_AI_ENABLED is not set).</Text>}
        </View>
        {messages.length > 0 && <IconButton icon="refresh" label="Start a new chat" onPress={() => { abortRef.current?.abort(); clearChat(); setDone(new Set()); }} />}
      </View>

      {/* Room at the bottom for the keyboard when typing, or for the floating tab bar when not. */}
      <View style={{ flex: 1, paddingBottom: keyboard > 0 ? keyboard : insets.bottom + 92 }}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: spacing.xs, paddingBottom: spacing.md, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <Animated.View entering={FadeIn} style={{ alignItems: 'center', marginTop: spacing.xl }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: glassTint('lavender'), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="sparkles" size={28} color={colors.plum} />
              </View>
              {helperOff ? (
                <>
                  <Text style={[type.h2, { textAlign: 'center', marginTop: spacing.md }]}>Helper isn’t available right now</Text>
                  <Text style={[type.small, { textAlign: 'center', paddingHorizontal: spacing.lg }]}>It’s taking a break. Your calendar, to-dos and gift plans all still work. Please check back later.</Text>
                </>
              ) : (
                <>
                  <Text style={[type.h2, { textAlign: 'center', marginTop: spacing.md }]}>Hi {me?.name}! How can I help?</Text>
                  <Text style={[type.small, { textAlign: 'center', marginBottom: spacing.lg }]}>Try one of these:</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
                    {SUGGESTIONS.map((s) => <Suggestion key={s} label={s} onPress={() => send(s)} />)}
                  </View>
                </>
              )}
            </Animated.View>
          }
          ListFooterComponent={showFollowUps ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 6, paddingHorizontal: 20 }} style={{ marginHorizontal: -20 }}>
              {followUps.map((f) => <Suggestion key={f.label} label={f.label} onPress={() => send(f.ask)} />)}
            </ScrollView>
          ) : null}
          renderItem={({ item }) => {
            const mine = item.role === 'user';
            const text = (item.text || (item.streaming ? '…' : '')).replace(/\*\*/g, '');
            if (mine) {
              return (
                <Animated.View entering={FadeIn.duration(200)} style={{ alignSelf: 'flex-end', maxWidth: '82%', marginBottom: spacing.md }}>
                  <View style={{ backgroundColor: colors.accent, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, borderCurve: 'continuous' }}>
                    <Text style={{ color: colors.onAccent, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 }}>{text}</Text>
                  </View>
                </Animated.View>
              );
            }
            return (
              <Animated.View entering={FadeIn.duration(200)} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginBottom: spacing.md }}>
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: glassTint('lavender'), alignItems: 'center', justifyContent: 'center' }}
                  accessibilityLabel="Merrily">
                  <Ionicons name="sparkles" size={14} color={colors.plum} />
                </View>
                <View style={{ flexShrink: 1, maxWidth: '86%' }}>
                  <Glass rounded={20} style={{ paddingHorizontal: 14, paddingVertical: 10, alignSelf: 'flex-start' }}>
                    <Text style={{ color: colors.text, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 }}>{text}</Text>
                  </Glass>
                  {!item.streaming && item.actions?.map((a, i) => {
                    const isDone = done.has(`${item.id}:${i}`);
                    return (
                      <Pressable key={i} onPress={() => runAction(item.id, a, i)} disabled={isDone} accessibilityRole="button"
                        style={({ pressed }) => ({ marginTop: spacing.sm, alignSelf: 'flex-start', minHeight: touch - 4, justifyContent: 'center', paddingHorizontal: spacing.md,
                          borderRadius: radius.pill, borderWidth: 1.5, borderColor: isDone ? colors.sage : colors.primary,
                          backgroundColor: isDone ? colors.sage : pressed ? colors.surfaceAlt : colors.surface })}>
                        <Text style={{ color: isDone ? colors.white : colors.primaryDark, fontFamily: fonts.bodyBold }}>{isDone ? '✓ Done' : actionLabel(a)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Animated.View>
            );
          }}
        />
        {/* Floating "Ask Merrily…" bar: mic + coral send. */}
        <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: spacing.sm }}>
          <Glass rounded={26} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, minHeight: 52, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 }}>
            <TextInput ref={inputRef} value={input} onChangeText={setInput} placeholder={helperOff ? 'Helper is unavailable' : 'Ask Merrily…'} placeholderTextColor={colors.sunset.muted}
              editable={!helperOff} multiline accessibilityLabel="Message Merrily" onSubmitEditing={() => send(input)} keyboardAppearance={scheme}
              style={{ flex: 1, minHeight: 40, maxHeight: 120, paddingVertical: 9, fontFamily: fonts.body, fontSize: 16, lineHeight: 22, color: colors.text }} />
            {/* No speech library in the app yet: the mic opens the keyboard, whose own mic does the listening. */}
            <Pressable onPress={() => { haptics.tap(); inputRef.current?.focus(); toast('Tap the mic on your keyboard to talk to Merrily.', 'info'); }}
              accessibilityRole="button" accessibilityLabel="Talk instead of typing" hitSlop={6}
              style={({ pressed }) => ({ width: 36, height: 40, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
              <Ionicons name="mic-outline" size={20} color={colors.textMuted} />
            </Pressable>
            <Pressable onPress={() => send(input)} disabled={busy || helperOff || !input.trim()} accessibilityRole="button" accessibilityLabel="Send" hitSlop={4}
              style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: busy || helperOff || !input.trim() ? colors.border : colors.primary, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={busy ? 'hourglass-outline' : 'send'} size={17} color={colors.onPrimary} />
            </Pressable>
          </Glass>
        </View>
      </View>
    </SafeAreaView>
  );
}

/** Soft lavender pill with a short prompt (the board's suggestion chips). */
function Suggestion({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { haptics.select(); onPress(); }} accessibilityRole="button" hitSlop={6}
      style={({ pressed }) => ({ paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.tabPill, opacity: pressed ? 0.7 : 1 })}>
      <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 13, lineHeight: 18, color: colors.accent }}>{label}</Text>
    </Pressable>
  );
}
