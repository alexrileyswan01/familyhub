import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip, IconButton, useKeyboardHeight } from '@/components/ui';
import { toast } from '@/components/Toast';
import { buildAgenda } from '@/features/calendar-reminders/agenda';
import { haptics } from '@/services/haptics';
import { isMockLLM, llm } from '@/services/llmService';
import { scheduleReminder } from '@/services/notificationService';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, radius, spacing, touch, type } from '@/theme';
import type { AssistantAction, ChatMessage } from '@/types/models';

const SUGGESTIONS = [
  'Gift ideas for Grandma under $40',
  'Remind me to wrap presents Friday at 8pm',
  'How do I start a gift swap?',
  'What’s coming up?',
  'Set up a holiday gift swap',
];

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
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const ctx = useMemo(() => ({
    userName: me?.name ?? 'there',
    members: members.map((m) => ({ id: m.id, name: m.name, relationship: m.relationship, interests: m.interests })),
    upcoming: buildAgenda(events, members, new Date(), 60).slice(0, 6).map((e) => ({ title: e.title, start: e.start })),
  }), [me?.name, members, events]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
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

  const actionLabel = (a: AssistantAction) => ({
    create_reminder: () => `🔔 Add reminder`,
    create_event: () => `📅 Add to calendar`,
    create_gift_group: () => `🎁 Create group`,
    add_gift_idea: () => `💝 Save “${a.type === 'add_gift_idea' ? a.title : ''}”`,
    navigate: () => `→ ${a.type === 'navigate' ? a.label : ''}`,
  })[a.type]();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Text style={type.title}>Family Helper ✨</Text>
          <Text style={type.small}>{isMockLLM ? 'Demo brain (offline). Connect an AI service for smarter replies.' : 'Ask me anything about gifts, plans and the app'}</Text>
        </View>
        {messages.length > 0 && <IconButton icon="refresh" label="Start a new chat" onPress={() => { abortRef.current?.abort(); clearChat(); setDone(new Set()); }} />}
      </View>

      {/* Room at the bottom for the keyboard when typing, or for the floating tab bar when not. */}
      <View style={{ flex: 1, paddingBottom: keyboard > 0 ? keyboard : insets.bottom + 92 }}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: spacing.lg, flexGrow: 1 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <Animated.View entering={FadeIn} style={{ alignItems: 'center', marginTop: spacing.xl }}>
              <Text style={{ fontSize: 56 }}>🧸</Text>
              <Text style={[type.h2, { textAlign: 'center', marginTop: spacing.sm }]}>Hi {me?.name}! How can I help?</Text>
              <Text style={[type.small, { textAlign: 'center', marginBottom: spacing.lg }]}>Try one of these:</Text>
              <View style={{ gap: spacing.sm, alignSelf: 'stretch' }}>
                {SUGGESTIONS.map((s) => <Chip key={s} label={s} onPress={() => send(s)} />)}
              </View>
            </Animated.View>
          }
          renderItem={({ item }) => {
            const mine = item.role === 'user';
            return (
              <Animated.View entering={FadeIn.duration(200)} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%', marginBottom: spacing.md }}>
                <View style={{ backgroundColor: mine ? colors.primary : colors.surface, padding: spacing.md, borderRadius: radius.md,
                  borderBottomRightRadius: mine ? 4 : radius.md, borderBottomLeftRadius: mine ? radius.md : 4 }}>
                  <Text style={{ color: mine ? colors.onPrimary : colors.text, fontSize: 16, lineHeight: 22 }}>
                    {(item.text || (item.streaming ? '…' : '')).replace(/\*\*/g, '')}
                  </Text>
                </View>
                {!item.streaming && item.actions?.map((a, i) => {
                  const isDone = done.has(`${item.id}:${i}`);
                  return (
                    <Pressable key={i} onPress={() => runAction(item.id, a, i)} disabled={isDone} accessibilityRole="button"
                      style={({ pressed }) => ({ marginTop: spacing.sm, minHeight: touch - 4, justifyContent: 'center', paddingHorizontal: spacing.md,
                        borderRadius: radius.pill, borderWidth: 1.5, borderColor: isDone ? colors.sage : colors.primary,
                        backgroundColor: isDone ? colors.sage : pressed ? colors.surfaceAlt : colors.surface })}>
                      <Text style={{ color: isDone ? colors.white : colors.primaryDark, fontFamily: fonts.bodyBold }}>{isDone ? '✓ Done' : actionLabel(a)}</Text>
                    </Pressable>
                  );
                })}
              </Animated.View>
            );
          }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }}>
          <TextInput value={input} onChangeText={setInput} placeholder="Ask about gifts, reminders, the app…" placeholderTextColor={colors.textMuted}
            multiline accessibilityLabel="Message the family helper" onSubmitEditing={() => send(input)}
            style={{ flex: 1, minHeight: touch, maxHeight: 120, backgroundColor: colors.bg, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 16, color: colors.text }} />
          <Pressable onPress={() => send(input)} disabled={busy || !input.trim()} accessibilityRole="button" accessibilityLabel="Send"
            style={{ width: touch, height: touch, borderRadius: touch / 2, backgroundColor: busy || !input.trim() ? colors.border : colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={busy ? 'hourglass-outline' : 'arrow-up'} size={22} color={colors.onPrimary} />
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
