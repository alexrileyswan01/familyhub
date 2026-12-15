import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Glass } from '@/components/ui';
import { relativeDay } from '@/features/calendar-reminders/agenda';
import { RSVP_OPTIONS, slotNudge, summarizeRsvps } from '@/features/calendar-reminders/booking';
import { useAppStore } from '@/store/appStore';
import { colors, fonts, radius, scheme, spacing } from '@/theme';
import { needsAnswerLine, needsAnswerStartsCollapsed } from './homeStrip';
import type { FamilyEvent, RsvpStatus } from '@/types/models';

/** On Home: show at most this many, with "See all (n)" for the rest. */
export const NEEDS_ANSWER_CAP = 2;

const when = (e: Pick<FamilyEvent, 'start' | 'allDay'>) => {
  const rel = relativeDay(e.start);
  const day = rel === 'Today' || rel === 'Tomorrow' ? rel : new Date(e.start).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  return e.allDay ? day : day + ' · ' + new Date(e.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

/**
 * One event on the "Needs your answer" card. Unanswered: Going / Maybe / Can't go right here, plus one open
 * slot to claim. Answered (this session): a calm one-line summary with "Change answer", which only switches the
 * answer (clearing it stays in the event sheet). The answer comes from the store, so if saving fails the store's
 * reload puts the buttons back and a toast says why. No haptics; the summary fades in with no bounce.
 */
function NeedsAnswerRow({ event, first, onOpen }: { event: FamilyEvent; first: boolean; onOpen: () => void }) {
  const meId = useAppStore((s) => s.currentUserId ?? undefined);
  const rsvps = useAppStore((s) => s.rsvps);
  const slots = useAppStore((s) => s.slots);
  const setRsvp = useAppStore((s) => s.setRsvp);
  const toggleSlot = useAppStore((s) => s.toggleSlot);
  const [changing, setChanging] = React.useState(false);
  const mine = summarizeRsvps(rsvps, event.id, meId).mine;
  const slot = slotNudge(slots, event.id, meId, mine);
  const title = event.title.replace(/\s*🎂$/, '');
  const showButtons = !mine || changing;

  const answer = (status: RsvpStatus) => {
    setChanging(false);
    if (status !== mine) setRsvp(event.id, status); // "Change answer" only switches, never clears
  };

  return (
    <View style={{ paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border }}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={title + ', ' + when(event) + '. Open in Plan'}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.7 : 1 })}>
        <View style={{ flex: 1 }}>
          <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>{title}</Text>
          <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 13, color: colors.textMuted }}>{when(event)}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </Pressable>

      {showButtons ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: 10 }}>
          {RSVP_OPTIONS.map((o) => {
            const on = mine === o.id;
            return (
              <Pressable key={o.id} onPress={() => answer(o.id)} accessibilityRole="button" accessibilityState={{ selected: on }}
                accessibilityLabel={(o.id === 'no' ? 'Can’t go to ' : o.label + ' to ') + title + (on ? ', your answer' : '')}
                style={({ pressed }) => ({
                  flex: 1, minHeight: 44, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
                  borderWidth: 1.5, borderColor: on ? colors.accent : colors.border, backgroundColor: on ? colors.accent : colors.surface, opacity: pressed ? 0.8 : 1,
                })}>
                <Text style={{ fontSize: 14 }}>{o.emoji}</Text>
                <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: on ? colors.onAccent : colors.text }}>
                  {o.label}{on ? ' ✓' : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Animated.View entering={FadeIn.duration(220)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <Text textBreakStrategy="simple" style={{ flex: 1, fontFamily: fonts.body, fontSize: 14, color: colors.text }}>
            {RSVP_OPTIONS.find((o) => o.id === mine)!.emoji}{' '}You said <Text style={{ fontFamily: fonts.bodyBold }}>{RSVP_OPTIONS.find((o) => o.id === mine)!.label}</Text>
          </Text>
          <Pressable onPress={() => setChanging(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel={'Change answer for ' + title}
            style={{ minHeight: 40, justifyContent: 'center' }}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: colors.primaryDark }}>Change answer</Text>
          </Pressable>
        </Animated.View>
      )}

      {slot && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingVertical: 6, paddingLeft: 12, paddingRight: 6,
          borderRadius: radius.sm, borderCurve: 'continuous', backgroundColor: scheme === 'dark' ? colors.surfaceAlt : colors.sun + '66' }}>
          <Text textBreakStrategy="simple" numberOfLines={2} style={{ flex: 1, fontFamily: fonts.body, fontSize: 13, color: colors.text }}>
            <Text style={{ fontFamily: fonts.bodyBold }}>{slot.label}</Text> still needs someone
          </Text>
          {/* Claiming a slot is its own action: it never changes your RSVP. */}
          <Pressable onPress={() => toggleSlot(slot.id)} hitSlop={6} accessibilityRole="button" accessibilityLabel={'I’ll take ' + slot.label + ' for ' + title}
            style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 12, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 })}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPrimary }}>I’ll take it</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/**
 * The "Needs your answer" section on Home, just below the hero. Renders nothing when there's nothing to answer.
 * One event: shown open, so answering is one tap. Two or more: a single quiet line that opens the rows inline
 * (a plain fade, no bounce). Once opened it stays open until Home next comes into focus (HomeScreen keys it on
 * focus), on purpose there is no collapse button; nothing is stored.
 */
export function NeedsAnswerCard({ events, total, onOpen, onSeeAll }: {
  events: FamilyEvent[]; total: number; onOpen: (e: FamilyEvent) => void; onSeeAll: () => void;
}) {
  const [opened, setOpened] = React.useState(false);
  if (!events.length) return null;
  if (needsAnswerStartsCollapsed(total) && !opened) {
    return (
      <Pressable onPress={() => setOpened(true)} accessibilityRole="button" accessibilityState={{ expanded: false }}
        accessibilityLabel={needsAnswerLine(total)} accessibilityHint="Shows them here so you can answer"
        style={({ pressed }) => ({ marginTop: 22, opacity: pressed ? 0.8 : 1 })}>
        <Glass variant="solid" tint="peach" rounded={radius.md} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 16 }}>
          <Ionicons name="help-circle-outline" size={20} color={colors.primaryDark} />
          <Text textBreakStrategy="simple" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ flex: 1, fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>
            {needsAnswerLine(total)}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
        </Glass>
      </Pressable>
    );
  }
  return (
    <View style={{ marginTop: 22 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text textBreakStrategy="simple" accessibilityRole="header" style={{ fontFamily: fonts.displayMedium, fontSize: 20, color: colors.text }}>Needs your answer</Text>
        {total > events.length && (
          <Pressable onPress={onSeeAll} hitSlop={10} accessibilityRole="button" accessibilityLabel={'See all ' + total + ' events that need your answer'}
            style={{ minHeight: 40, justifyContent: 'center' }}>
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: colors.primaryDark }}>See all ({total})</Text>
          </Pressable>
        )}
      </View>
      <Animated.View entering={opened ? FadeIn.duration(260) : undefined}>
        <Glass variant="solid" tint="peach" rounded={radius.md} style={{ paddingHorizontal: 16, paddingVertical: 2 }}>
          {events.map((e, i) => <NeedsAnswerRow key={e.id} event={e} first={i === 0} onOpen={() => onOpen(e)} />)}
        </Glass>
      </Animated.View>
    </View>
  );
}
