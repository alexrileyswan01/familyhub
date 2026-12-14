import { useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { toast } from '@/components/Toast';
import { buildSampleFamily } from '@/data/seed';
import * as cloud from '@/services/cloud';
import {
  eventToRow, groupToRow, ideaToRow, memberToRow, reminderToRow, slotToRow,
} from '@/services/cloud/mappers';
import { applyRsvp, slotsFor } from '@/features/calendar-reminders/booking';
import { activeMarks, clampRange, dayKey, isValidMark, MAX_ACTIVE_MARKS, pruneMarks, upsertMark } from '@/features/plan/availability';
import { canChangeItem, canToggleReminder, isLimitedEditor, isToggleOnlyPatch, NOT_YOURS_MESSAGE } from '@/services/editRights';
import { cancelAllReminders, syncReminderAlerts } from '@/services/notificationService';
import { useEventAlertPrefs } from './eventAlertPrefs';
import type {
  BusyMark, ChatMessage, ConnectedRetailerAccount, EventRsvp, EventSlot, FamilyEvent, FamilyInvite, FamilyRole, FamilySpace,
  GameSession, GiftAssignment, GiftIdea, GiftingGroup, ID, InviteChannel, ReminderItem, RsvpStatus, User,
} from '@/types/models';
import { makeId, makeInviteCode, nowISO } from '@/utils/id';
import { avatarPalette, ThemePreference } from '@/theme';

type Draft<T> = Omit<T, 'id' | 'familyId' | 'createdBy' | 'createdAt' | 'addedById'>;

/** demo = the sample family, only on this phone. cloud = a real family shared through Supabase. */
export type DataMode = 'demo' | 'cloud';

interface AppState {
  // auth
  currentUserId: ID | null;
  hydrated: boolean;
  mode: DataMode | null;
  syncing: boolean;
  /** Signed in with a family code only (a guest account on this phone, no email yet). */
  isGuest: boolean;
  // family
  users: Record<ID, User>;
  family: FamilySpace | null;
  invites: FamilyInvite[];
  // calendar & reminders
  events: FamilyEvent[];
  reminders: ReminderItem[];
  // RSVPs and sign-up slots on events (the bookable calendar)
  rsvps: EventRsvp[];
  slots: EventSlot[];
  /** Shared families: false until the database has the RSVP/slot tables (migration 0020). Always true in the sample family. */
  bookingReady: boolean;
  /**
   * "Mark myself busy" (issue #59): whole days each member marked busy or maybe busy. Kept on this phone only
   * for now, so it's shown in the sample family and hidden in shared families until migration 0023 and sync exist.
   */
  busy: BusyMark[];
  // gifting
  groups: GiftingGroup[];
  ideas: GiftIdea[];
  assignments: GiftAssignment[];
  accounts: ConnectedRetailerAccount[];
  // assistant & games
  messages: ChatMessage[];
  sessions: GameSession[];
  // per-user appearance (System / Light / Dark), kept across sign-outs
  themeByUser: Record<ID, ThemePreference>;

  // ---- actions ----
  signIn: (user: Pick<User, 'name' | 'email'>) => void;
  /** After the emailed code checks out: remember the account, then load (or set up) their family. */
  startCloudSession: (account: { userId: string; email?: string; name?: string; guest?: boolean }) => Promise<void>;
  /** Family-code sign-in: a guest account on this phone, joined straight into the family. Returns an error message, or null. */
  joinWithFamilyCode: (code: string, myName: string) => Promise<string | null>;
  /** After a guest confirms their email: they can now sign in with it on any phone. */
  emailLinked: (email: string) => void;
  /** Admins: replace the family code. Returns an error message, or null. */
  newFamilyCode: () => Promise<string | null>;
  /** Admins: take someone out of the family. Returns an error message, or null. */
  removeMember: (id: ID) => Promise<string | null>;
  /** Pull the latest family data from Supabase. Safe to call any time; does nothing in demo mode. */
  /** preferFamilyId: show this family if they belong to it (after creating or joining one). Otherwise the one already showing. */
  refreshFromCloud: (preferFamilyId?: ID) => Promise<void>;
  applySnapshot: (snap: cloud.Snapshot) => void;
  createFamilyCloud: (familyName: string, myName: string) => Promise<string | null>;
  joinFamilyCloud: (code: string, myName: string) => Promise<string | null>;
  setMemberPhoto: (memberId: ID, localUri: string | undefined) => Promise<void>;
  signOut: () => void;
  /** Permanently deletes the signed-in account, then everything this phone kept for it. Returns an error message, or null. */
  deleteAccount: () => Promise<string | null>;
  loadSampleFamily: () => void;
  resetAll: () => void;

  createFamily: (name: string) => void;
  joinFamily: (code: string) => boolean;
  addMember: (m: Omit<User, 'id' | 'avatarColor'> & { avatarColor?: string }) => ID;
  updateMember: (id: ID, patch: Partial<User>) => void;
  /** Sample family only: makes a local invite with a made-up code. In a shared family use createInviteCloud. */
  createInvite: (channel: InviteChannel, role: FamilyRole, sentTo?: string) => FamilyInvite;
  /** Shared family: the server makes and saves the invite (and its code). Returns the invite, or an error message. */
  createInviteCloud: (channel: InviteChannel, role: FamilyRole, sentTo?: string) => Promise<{ invite?: FamilyInvite; error?: string }>;

  addEvent: (e: Draft<FamilyEvent>) => FamilyEvent;
  updateEvent: (id: ID, patch: Partial<FamilyEvent>) => void;
  deleteEvent: (id: ID) => void;
  /** Put back something just deleted (the Undo button on the toast). Keeps the same id. */
  restoreEvent: (e: FamilyEvent) => void;

  /** Your own RSVP on an event; null clears it. */
  setRsvp: (eventId: ID, status: RsvpStatus | null) => void;
  /** Add (no id) or change one of your own busy marks. Returns the saved mark, or null if it wasn't allowed. */
  saveBusyMark: (mark: Pick<BusyMark, 'fromDay' | 'toDay' | 'status'> & { id?: ID }) => BusyMark | null;
  /** Remove one of your own busy marks. Returns what was removed, for Undo. */
  removeBusyMark: (id: ID) => BusyMark | null;
  /** Put a busy mark back exactly as it was (the Undo button). Only your own. */
  restoreBusyMark: (mark: BusyMark) => void;
  /** Host: add sign-up slots to an event (after the event itself is saved). */
  addSlots: (eventId: ID, labels: string[]) => void;
  /** Host: rename a slot. */
  renameSlot: (id: ID, label: string) => void;
  /** Host: remove a slot. */
  removeSlot: (id: ID) => void;
  /** Claim an open slot, let go of your own, or (host) free someone else's. */
  toggleSlot: (id: ID) => Promise<void>;

  addReminder: (r: Draft<ReminderItem>) => ReminderItem;
  updateReminder: (id: ID, patch: Partial<ReminderItem>) => void;
  toggleReminder: (id: ID) => void;
  deleteReminder: (id: ID) => void;
  restoreReminder: (r: ReminderItem) => void;

  addGroup: (g: Draft<GiftingGroup>) => GiftingGroup;
  updateGroup: (id: ID, patch: Partial<GiftingGroup>) => void;
  deleteGroup: (id: ID) => void;
  addIdea: (i: Draft<GiftIdea>) => GiftIdea;
  updateIdea: (id: ID, patch: Partial<GiftIdea>) => void;
  deleteIdea: (id: ID) => void;
  restoreIdea: (i: GiftIdea) => void;
  toggleClaim: (id: ID) => void;

  setAssignments: (groupId: ID, pairs: { giverId: ID; receiverId: ID }[]) => void;
  revealAssignment: (id: ID) => void;
  clearAssignments: (groupId: ID) => void;

  upsertAccount: (a: ConnectedRetailerAccount) => void;
  removeAccount: (id: ID) => void;

  appendMessage: (m: Omit<ChatMessage, 'id' | 'createdAt'>) => ID;
  updateMessage: (id: ID, patch: Partial<ChatMessage>) => void;
  clearChat: () => void;

  recordSession: (s: Omit<GameSession, 'id'>) => void;
  setThemePreference: (userId: ID, pref: ThemePreference) => void;
}

const empty = {
  currentUserId: null, users: {}, family: null, invites: [], events: [], reminders: [], rsvps: [] as EventRsvp[], slots: [] as EventSlot[], bookingReady: true, busy: [] as BusyMark[], groups: [],
  ideas: [], assignments: [], accounts: [], messages: [], sessions: [], mode: null as DataMode | null, isGuest: false,
};

// Deletes still on their way to the server, so an Undo can wait for them before re-adding.
const pendingDeletes = new Map<string, Promise<unknown>>();
const removeTracked = (table: Parameters<typeof cloud.cloudWrite.remove>[0], id: ID) => {
  const p = cloud.cloudWrite.remove(table, id);
  pendingDeletes.set(id, p);
  p.finally(() => { if (pendingDeletes.get(id) === p) pendingDeletes.delete(id); });
  return p;
};
const afterDelete = (id: ID) => pendingDeletes.get(id) ?? Promise.resolve();
// New events still on their way to the server, so slots added straight away wait for their event.
const pendingInserts = new Map<string, Promise<unknown>>();
const afterInsert = (id: ID) => pendingInserts.get(id) ?? Promise.resolve();
// What an event delete took with it (its slots and RSVPs), so Undo can put them back.
const deletedExtras = new Map<string, { slots: EventSlot[]; rsvps: EventRsvp[] }>();

/** Send a change to Supabase. If it fails, say so and reload, so the phone never drifts from the family copy. */
const save = (p: Promise<cloud.CloudResult<unknown>>) => {
  p.then((r) => {
    if (r.ok) return;
    toast(`Couldn’t save that: ${r.error}`, 'warn');
    useAppStore.getState().refreshFromCloud();
  });
};

/**
 * Kids and guests may only change events/reminders they created (database rule, migration 0018).
 * Returns false (and says why) when the signed-in person isn't allowed to change this item.
 */
const mayChange = (item: { createdBy?: string | null; assignedMemberId?: string | null } | undefined, opts?: { reminderToggle?: boolean }) => {
  const s = useAppStore.getState();
  if (!item || s.mode !== 'cloud') return true;
  const me = s.currentUserId ? s.users[s.currentUserId] : undefined;
  const limited = isLimitedEditor(me, s.isGuest, s.mode);
  const meId = s.currentUserId ?? undefined;
  // Kids and guests may also tick off a reminder assigned to them, but change nothing else on it.
  if (opts?.reminderToggle ? canToggleReminder(limited, meId, item) : canChangeItem(limited, meId, item)) return true;
  toast(NOT_YOURS_MESSAGE, 'warn');
  return false;
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      const me = () => get().currentUserId ?? 'anonymous';
      const famId = () => get().family?.id ?? 'local';
      const isCloud = () => get().mode === 'cloud' && Boolean(get().family);
      /** Keep this phone's reminder alerts in step with the family's reminders (only stored here, never synced). */
      const syncAlerts = (alsoCancel: string[] = []) => {
        syncReminderAlerts(() => ({ reminders: get().reminders, meId: get().currentUserId }), alsoCancel).then((changes) => {
          if (!Object.keys(changes).length) return;
          set((s) => ({
            reminders: s.reminders.map((r) => {
              const c = changes[r.id];
              // skip if something else (e.g. the editor) changed the alert meanwhile
              return c && r.notificationId === c.from ? { ...r, notificationId: c.to } : r;
            }),
          }));
        });
      };

      return {
        ...empty,
        hydrated: false,
        syncing: false,
        themeByUser: {},

        startCloudSession: async ({ userId, email, name: givenName, guest = false }) => {
          // Until they make or join a family, the account stands in as a placeholder member.
          const placeholder = `auth:${userId}`;
          const name = givenName ?? (email ?? '').split('@')[0].replace(/[._-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
          set({
            ...empty, mode: 'cloud', currentUserId: placeholder, isGuest: guest,
            users: { [placeholder]: { id: placeholder, name, email, avatarEmoji: '🙂', avatarColor: avatarPalette[0], role: 'admin' } },
          });
          await get().refreshFromCloud();
        },

        refreshFromCloud: async (preferFamilyId) => {
          if (get().mode !== 'cloud') return;
          set({ syncing: true });
          const r = await cloud.fetchSnapshot(preferFamilyId ?? get().family?.id);
          set({ syncing: false });
          if (!r.ok) {
            if (r.error === 'Signed out') { set({ ...empty }); cancelAllReminders(); useEventAlertPrefs.getState().reset(); } // their sign-in expired: back to the start screen
            return; // offline: keep showing what's on the phone
          }
          if (r.data) get().applySnapshot(r.data);
        },

        applySnapshot: (snap) => {
          const stillThere = new Set(snap.reminders.map((r) => r.id));
          const gone = get().reminders.filter((r) => r.notificationId && !stillThere.has(r.id)).map((r) => r.notificationId!);
          set((s) => {
          // Keep what only lives on this phone: calendar/notification links and which draws you've peeked at.
          const deviceCal = Object.fromEntries(s.events.map((e) => [e.id, e.deviceCalendarEventId]));
          const notif = Object.fromEntries(s.reminders.map((r) => [r.id, r.notificationId]));
          const seen = new Set(s.assignments.filter((a) => a.revealed).map((a) => a.id));
          const placeholder = s.currentUserId?.startsWith('auth:') ? s.currentUserId : null;
          return {
            family: snap.family, users: snap.users, currentUserId: snap.meId, invites: snap.invites,
            events: snap.events.map((e) => ({ ...e, deviceCalendarEventId: deviceCal[e.id] })),
            reminders: snap.reminders.map((r) => ({ ...r, notificationId: notif[r.id] })),
            groups: snap.groups, ideas: snap.ideas,
            rsvps: snap.rsvps, slots: snap.slots, bookingReady: snap.bookingReady,
            assignments: snap.assignments.map((a) => ({ ...a, revealed: a.revealed || seen.has(a.id) })),
            // carry the appearance choice over from the placeholder account to the real member
            themeByUser: placeholder && s.themeByUser[placeholder] ? { ...s.themeByUser, [snap.meId]: s.themeByUser[placeholder] } : s.themeByUser,
          };
          });
          syncAlerts(gone);
        },

        createFamilyCloud: async (familyName, myName) => {
          const r = await cloud.createFamily(familyName, myName);
          if (!r.ok) return r.error;
          await get().refreshFromCloud(r.data);
          return null;
        },
        joinWithFamilyCode: async (code, myName) => {
          const auth = await cloud.cloudAuth.guestSignIn();
          if (!auth.ok) return auth.error;
          const r = await cloud.joinFamily(code, myName);
          if (!r.ok) return r.error; // the guest account stays on this phone, so a retry reuses it
          await get().startCloudSession({ userId: auth.data.userId, name: myName, guest: true });
          return null;
        },
        emailLinked: (email) => {
          const meId = get().currentUserId;
          set((s) => ({ isGuest: false, users: meId && s.users[meId] ? { ...s.users, [meId]: { ...s.users[meId], email } } : s.users }));
          if (meId && isCloud()) save(cloud.cloudWrite.update('members', meId, { email }));
        },
        newFamilyCode: async () => {
          const fam = get().family;
          if (!fam) return 'No family yet';
          if (!isCloud()) { // sample family: just make one up
            set({ family: { ...fam, inviteCode: makeInviteCode(8) } });
            return null;
          }
          const r = await cloud.newFamilyCode(fam.id);
          if (!r.ok) return r.error;
          set((s) => ({ family: s.family ? { ...s.family, inviteCode: r.data } : s.family }));
          return null;
        },
        removeMember: async (id) => {
          if (isCloud()) {
            const r = await cloud.removeMember(id);
            if (!r.ok) return r.error;
            await get().refreshFromCloud();
            return null;
          }
          set((s) => {
            const users = { ...s.users };
            delete users[id];
            return { users, family: s.family ? { ...s.family, memberIds: s.family.memberIds.filter((m) => m !== id) } : s.family };
          });
          return null;
        },
        joinFamilyCloud: async (code, myName) => {
          const r = await cloud.joinFamily(code, myName);
          if (!r.ok) return r.error;
          await get().refreshFromCloud(r.data);
          return null;
        },

        setMemberPhoto: async (memberId, localUri) => {
          const fam = get().family;
          // Show the new photo straight away; in a shared family, upload it for everyone else too.
          set((s) => ({ users: { ...s.users, [memberId]: { ...s.users[memberId], photoUri: localUri } } }));
          if (!isCloud() || !fam) return;
          const r = localUri ? await cloud.uploadPhoto(fam.id, memberId, localUri) : await cloud.removePhoto(fam.id, memberId);
          if (!r.ok) { toast(`Couldn’t save the photo: ${r.error}`, 'warn'); return; }
          if (r.data && 'url' in r.data) {
            const url = r.data.url;
            set((s) => ({ users: { ...s.users, [memberId]: { ...s.users[memberId], photoUri: url } } }));
          }
        },

        signIn: ({ name, email }) => {
          const existing = Object.values(get().users).find((u) => email && u.email === email);
          if (existing) return set({ currentUserId: existing.id });
          const id = makeId('u');
          const user: User = { id, name, email, avatarEmoji: '😊', avatarColor: avatarPalette[0], role: 'admin' };
          set((s) => ({ users: { ...s.users, [id]: user }, currentUserId: id }));
        },
        signOut: () => {
          if (get().mode === 'cloud') {
            cloud.cloudAuth.signOut();
            set({ ...empty }); // the family's data stays safe in Supabase; clear this phone's copy
          } else set({ currentUserId: null });
          cancelAllReminders(); // the next person on this phone shouldn't get this account's alerts
          useEventAlertPrefs.getState().reset(); // ...or this account's event-alert choices
        },
        deleteAccount: async () => {
          if (get().mode === 'cloud') {
            const r = await cloud.deleteMyAccount();
            if (!r.ok) return r.error;
          }
          // Forget everything this phone kept for them, including alerts and their appearance choice.
          await cancelAllReminders();
          useEventAlertPrefs.getState().reset();
          const { currentUserId } = get();
          set((s) => {
            const themeByUser = { ...s.themeByUser };
            if (currentUserId) delete themeByUser[currentUserId];
            return { ...empty, themeByUser };
          });
          return null;
        },

        loadSampleFamily: () => {
          if (get().mode === 'cloud') cloud.cloudAuth.signOut(); // keep the demo and a real family apart
          const seed = buildSampleFamily();
          set({
            ...empty,
            users: Object.fromEntries(seed.users.map((u) => [u.id, u])),
            family: seed.family, events: seed.events, reminders: seed.reminders, rsvps: seed.rsvps, slots: seed.slots, groups: seed.groups,
            ideas: seed.ideas, accounts: seed.accounts, currentUserId: seed.currentUserId, mode: 'demo',
          });
        },
        resetAll: () => set({ ...empty }),

        createFamily: (name) => {
          const id = me();
          set({ family: { id: makeId('fam'), name, memberIds: [id], inviteCode: makeInviteCode(), createdAt: nowISO() } });
        },
        joinFamily: (code) => {
          // Mock: a backend would look the code up. Locally we accept the current family's code
          // or any pending invite code.
          const s = get();
          const normalized = code.trim().toUpperCase();
          const ok = s.family?.inviteCode === normalized || s.invites.some((i) => i.code === normalized && i.status === 'pending');
          if (ok && s.family && !s.family.memberIds.includes(me())) {
            set({ family: { ...s.family, memberIds: [...s.family.memberIds, me()] } });
          }
          return ok;
        },
        addMember: (m) => {
          const id = makeId('u');
          const color = m.avatarColor ?? avatarPalette[Object.keys(get().users).length % avatarPalette.length];
          set((s) => ({
            users: { ...s.users, [id]: { ...m, id, avatarColor: color } },
            family: s.family ? { ...s.family, memberIds: [...s.family.memberIds, id] } : s.family,
          }));
          if (isCloud()) save(cloud.cloudWrite.insert('members', { id, family_id: famId(), ...memberToRow({ ...m, avatarColor: color }) }));
          return id;
        },
        updateMember: (id, patch) => {
          set((s) => ({ users: { ...s.users, [id]: { ...s.users[id], ...patch } } }));
          if (isCloud()) save(cloud.cloudWrite.update('members', id, memberToRow(patch)));
        },
        createInvite: (channel, role, sentTo) => {
          const invite: FamilyInvite = {
            id: makeId('inv'), familyId: famId(), code: makeInviteCode(), channel, role, sentTo,
            createdAt: nowISO(), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(), status: 'pending',
          };
          set((s) => ({ invites: [invite, ...s.invites] }));
          return invite;
        },
        createInviteCloud: async (channel, role, sentTo) => {
          const fam = get().family;
          if (!fam || !isCloud()) return { error: 'No shared family yet' };
          const r = await cloud.createInvite(fam.id, channel, role, sentTo);
          if (!r.ok) return { error: r.error };
          set((s) => ({ invites: [r.data, ...s.invites.filter((i) => i.id !== r.data.id)] }));
          return { invite: r.data };
        },

        addEvent: (e) => {
          const event: FamilyEvent = { ...e, id: makeId('evt'), familyId: famId(), createdBy: me() };
          set((s) => ({ events: [...s.events, event] }));
          if (isCloud()) {
            const p = cloud.cloudWrite.insert('events', eventToRow(event));
            pendingInserts.set(event.id, p);
            p.finally(() => pendingInserts.delete(event.id));
            save(p);
          }
          return event;
        },
        updateEvent: (id, patch) => {
          if (!mayChange(get().events.find((x) => x.id === id))) return;
          set((s) => ({ events: s.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
          if (isCloud()) save(cloud.cloudWrite.update('events', id, eventToRow(patch)));
        },
        deleteEvent: (id) => {
          if (!mayChange(get().events.find((x) => x.id === id))) return;
          // its slots and RSVPs go with it (the database cascades the same way)
          deletedExtras.set(id, { slots: get().slots.filter((x) => x.eventId === id), rsvps: get().rsvps.filter((x) => x.eventId === id) });
          set((s) => ({ events: s.events.filter((e) => e.id !== id), slots: s.slots.filter((x) => x.eventId !== id), rsvps: s.rsvps.filter((x) => x.eventId !== id) }));
          if (isCloud()) save(removeTracked('events', id));
        },
        restoreEvent: (e) => {
          const extras = deletedExtras.get(e.id);
          deletedExtras.delete(e.id);
          const meId = get().currentUserId;
          // In a shared family, slots come back open and only your own RSVP returns: nobody can claim or answer for someone else.
          const slots = (extras?.slots ?? []).map((x) => (isCloud() ? { ...x, claimedById: undefined } : x));
          const rsvps = (extras?.rsvps ?? []).filter((r) => !isCloud() || r.memberId === meId);
          set((s) => ({
            events: s.events.some((x) => x.id === e.id) ? s.events : [...s.events, e],
            slots: [...s.slots.filter((x) => x.eventId !== e.id), ...slots],
            rsvps: [...s.rsvps.filter((x) => x.eventId !== e.id), ...rsvps],
          }));
          if (!isCloud()) return;
          const fam = famId();
          save(afterDelete(e.id).then(() => cloud.cloudWrite.insert('events', eventToRow(e))).then(async (r) => {
            if (!r.ok || !get().bookingReady) return r;
            if (slots.length) { const sr = await cloud.cloudWrite.insert('event_slots', slots.map((x) => slotToRow(x, fam))); if (!sr.ok) return sr; }
            const mine = rsvps.find((x) => x.memberId === meId);
            return mine ? cloud.setMyRsvp(fam, e.id, mine.memberId, mine.status) : r;
          }));
        },

        setRsvp: (eventId, status) => {
          const meId = get().currentUserId;
          if (!meId) return;
          set((s) => ({ rsvps: applyRsvp(s.rsvps, eventId, meId, status) }));
          if (isCloud()) save(afterInsert(eventId).then(() => cloud.setMyRsvp(famId(), eventId, meId, status)));
        },
        // Busy marks live on this phone only until PR (b) adds migration 0023 and sync, so they only work in the sample family.
        saveBusyMark: (input) => {
          const meId = get().currentUserId;
          if (!meId || !markBusyEnabled(get())) return null;
          const range = clampRange(input.fromDay, input.toDay);
          const list = get().busy ?? [];
          const old = input.id ? list.find((x) => x.id === input.id) : undefined;
          if (input.id && (!old || old.memberId !== meId)) return null; // only your own marks
          const today = dayKey(new Date());
          if (!old && range.toDay >= today && activeMarks(list, meId, today).length >= MAX_ACTIVE_MARKS) return null;
          const mark: BusyMark = { id: old?.id ?? makeId('busy'), memberId: meId, ...range, status: input.status };
          if (!isValidMark(mark)) return null;
          set({ busy: upsertMark(pruneMarks(list, today), mark) });
          return mark;
        },
        removeBusyMark: (id) => {
          const meId = get().currentUserId;
          const list = get().busy ?? [];
          const old = list.find((x) => x.id === id);
          if (!old || old.memberId !== meId) return null;
          set({ busy: list.filter((x) => x.id !== id) });
          return old;
        },
        restoreBusyMark: (mark) => {
          if (mark.memberId !== get().currentUserId || !markBusyEnabled(get()) || !isValidMark(mark)) return;
          set((st) => ({ busy: upsertMark(st.busy ?? [], mark) }));
        },
        addSlots: (eventId, labels) => {
          const event = get().events.find((x) => x.id === eventId);
          if (!labels.length || !mayChange(event)) return;
          const start = slotsFor(get().slots, eventId).reduce((m, x) => Math.max(m, x.position + 1), 0);
          const added: EventSlot[] = labels.map((label, i) => ({ id: makeId('slot'), eventId, label, position: start + i, createdBy: me() }));
          set((s) => ({ slots: [...s.slots, ...added] }));
          if (isCloud()) save(afterInsert(eventId).then(() => cloud.cloudWrite.insert('event_slots', added.map((x) => slotToRow(x, famId())))));
        },
        renameSlot: (id, label) => {
          const slot = get().slots.find((x) => x.id === id);
          if (!slot || !label.trim() || !mayChange(get().events.find((x) => x.id === slot.eventId))) return;
          set((s) => ({ slots: s.slots.map((x) => (x.id === id ? { ...x, label: label.trim() } : x)) }));
          if (isCloud()) save(cloud.cloudWrite.update('event_slots', id, slotToRow({ label })));
        },
        removeSlot: (id) => {
          const slot = get().slots.find((x) => x.id === id);
          if (!slot || !mayChange(get().events.find((x) => x.id === slot.eventId))) return;
          set((s) => ({ slots: s.slots.filter((x) => x.id !== id) }));
          if (isCloud()) save(cloud.cloudWrite.remove('event_slots', id));
        },
        toggleSlot: async (id) => {
          const slot = get().slots.find((x) => x.id === id);
          const meId = get().currentUserId;
          if (!slot || !meId) return;
          const take = !slot.claimedById && !slot.claimedByGuest;
          // Someone else's slot: only the host may free it.
          if (!take && (slot.claimedByGuest || slot.claimedById !== meId) && !mayChange(get().events.find((x) => x.id === slot.eventId))) return;
          const before = slot.claimedById;
          const beforeGuest = slot.claimedByGuest;
          set((s) => ({ slots: s.slots.map((x) => (x.id === id ? { ...x, claimedById: take ? meId : undefined, claimedByGuest: undefined } : x)) }));
          if (!isCloud()) return;
          await afterInsert(slot.eventId);
          const r = await cloud.claimEventSlot(id, take);
          if (r.ok && r.data) return;
          // Put it back the way it was, say why, and catch up with whoever got there first.
          set((s) => ({ slots: s.slots.map((x) => (x.id === id ? { ...x, claimedById: before, claimedByGuest: beforeGuest } : x)) }));
          toast(r.ok ? (take ? 'Someone just claimed that one. Pick another?' : 'That slot already changed.') : `Couldn’t save that: ${r.error}`, 'warn');
          get().refreshFromCloud();
        },

        addReminder: (r) => {
          const reminder: ReminderItem = { ...r, id: makeId('rem'), familyId: famId(), createdBy: me() };
          set((s) => ({ reminders: [...s.reminders, reminder] }));
          if (isCloud()) save(cloud.cloudWrite.insert('reminders', reminderToRow(reminder)));
          return reminder;
        },
        updateReminder: (id, patch) => {
          if (!mayChange(get().reminders.find((x) => x.id === id), { reminderToggle: isToggleOnlyPatch(patch) })) return;
          set((s) => ({ reminders: s.reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
          if (isCloud()) save(cloud.cloudWrite.update('reminders', id, reminderToRow(patch)));
        },
        toggleReminder: (id) => {
          if (!mayChange(get().reminders.find((x) => x.id === id), { reminderToggle: true })) return;
          const next = !get().reminders.find((r) => r.id === id)?.completed;
          set((s) => ({ reminders: s.reminders.map((r) => (r.id === id ? { ...r, completed: next } : r)) }));
          if (isCloud()) save(cloud.cloudWrite.update('reminders', id, reminderToRow({ completed: next })));
        },
        deleteReminder: (id) => {
          if (!mayChange(get().reminders.find((x) => x.id === id))) return;
          set((s) => ({ reminders: s.reminders.filter((r) => r.id !== id) }));
          if (isCloud()) save(removeTracked('reminders', id));
        },
        restoreReminder: (r) => {
          set((s) => ({ reminders: s.reminders.some((x) => x.id === r.id) ? s.reminders : [...s.reminders, r] }));
          if (isCloud()) save(afterDelete(r.id).then(() => cloud.cloudWrite.insert('reminders', reminderToRow(r))));
        },

        addGroup: (g) => {
          const group: GiftingGroup = { ...g, id: makeId('grp'), familyId: famId(), createdBy: me() };
          set((s) => ({ groups: [...s.groups, group] }));
          if (isCloud()) save(cloud.cloudWrite.insert('gift_groups', groupToRow(group)));
          return group;
        },
        updateGroup: (id, patch) => {
          set((s) => ({ groups: s.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
          if (isCloud()) save(cloud.cloudWrite.update('gift_groups', id, groupToRow(patch)));
        },
        deleteGroup: (id) => {
          set((s) => ({
            groups: s.groups.filter((g) => g.id !== id),
            ideas: s.ideas.filter((i) => i.groupId !== id),
            assignments: s.assignments.filter((a) => a.groupId !== id),
          }));
          if (isCloud()) save(cloud.cloudWrite.remove('gift_groups', id));
        },
        addIdea: (i) => {
          const idea: GiftIdea = { ...i, id: makeId('idea'), addedById: me(), createdAt: nowISO() };
          set((s) => ({ ideas: [idea, ...s.ideas] }));
          if (isCloud()) save(cloud.cloudWrite.insert('gift_ideas', ideaToRow(idea, famId())));
          return idea;
        },
        updateIdea: (id, patch) => {
          set((s) => ({ ideas: s.ideas.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
          if (!isCloud()) return;
          save(cloud.cloudWrite.update('gift_ideas', id, ideaToRow(patch)));
          // "bought it" lives with the claim, which the recipient can't see
          if ('purchased' in patch) save(cloud.cloudWrite.update('gift_claims', id, { purchased: Boolean(patch.purchased), updated_at: nowISO() }, 'idea_id'));
        },
        deleteIdea: (id) => {
          set((s) => ({ ideas: s.ideas.filter((i) => i.id !== id) }));
          if (isCloud()) save(removeTracked('gift_ideas', id));
        },
        restoreIdea: (i) => {
          set((s) => ({ ideas: s.ideas.some((x) => x.id === i.id) ? s.ideas : [i, ...s.ideas] }));
          if (!isCloud()) return;
          // the claim was removed with the idea; put it back after the idea exists
          const claim = i.claimedById
            ? () => cloud.cloudWrite.insert('gift_claims', { idea_id: i.id, family_id: famId(), claimed_by: i.claimedById, purchased: Boolean(i.purchased) })
            : null;
          save(afterDelete(i.id).then(() => cloud.cloudWrite.insert('gift_ideas', ideaToRow(i, famId()))).then((r) => (r.ok && claim ? claim() : r)));
        },
        toggleClaim: (id) => {
          const idea = get().ideas.find((i) => i.id === id);
          if (!idea || (idea.claimedById && idea.claimedById !== me())) return; // claimed by someone else
          const unclaim = idea.claimedById === me();
          set((s) => ({
            ideas: s.ideas.map((i) => (i.id !== id ? i : unclaim ? { ...i, claimedById: undefined, purchased: false } : { ...i, claimedById: me() })),
          }));
          if (!isCloud()) return;
          save(unclaim
            ? cloud.cloudWrite.remove('gift_claims', id, 'idea_id')
            : cloud.cloudWrite.insert('gift_claims', { idea_id: id, family_id: famId(), claimed_by: me() }));
        },

        setAssignments: (groupId, pairs) => set((s) => ({
          assignments: [
            ...s.assignments.filter((a) => a.groupId !== groupId),
            ...pairs.map((p) => ({ id: makeId('asg'), groupId, ...p, revealed: false, createdAt: nowISO() })),
          ],
          groups: s.groups.map((g) => (g.id === groupId && g.exchange ? { ...g, exchange: { ...g.exchange, drawnAt: nowISO() } } : g)),
        })),
        revealAssignment: (id) => set((s) => ({ assignments: s.assignments.map((a) => (a.id === id ? { ...a, revealed: true } : a)) })),
        clearAssignments: (groupId) => {
          set((s) => ({
            assignments: s.assignments.filter((a) => a.groupId !== groupId),
            groups: s.groups.map((g) => (g.id === groupId && g.exchange ? { ...g, exchange: { ...g.exchange, drawnAt: undefined } } : g)),
          }));
          // In a shared family the next spin redraws on the server, replacing everyone's matches.
          if (isCloud()) save(cloud.cloudWrite.update('gift_groups', groupId, { exchange_drawn_at: null }));
        },

        upsertAccount: (a) => set((s) => ({ accounts: [...s.accounts.filter((x) => x.id !== a.id), a] })),
        removeAccount: (id) => set((s) => ({ accounts: s.accounts.filter((a) => a.id !== id) })),

        appendMessage: (m) => {
          const id = makeId('msg');
          set((s) => ({ messages: [...s.messages, { ...m, id, createdAt: nowISO() }] }));
          return id;
        },
        updateMessage: (id, patch) => set((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
        clearChat: () => set({ messages: [] }),

        setThemePreference: (userId, pref) => set((s) => ({ themeByUser: { ...s.themeByUser, [userId]: pref } })),

        recordSession: (sess) => set((s) => ({ sessions: [{ ...sess, id: makeId('game') }, ...s.sessions].slice(0, 50) })),
      };
    },
    {
      name: 'familyhub-v1',
      storage: createJSONStorage(() => AsyncStorage),
      // In a shared (cloud) family, chat history and invite codes aren't kept on the phone: invites are
      // fetched again with every refresh, and the chat is a scratchpad that restarts with the app. Demo
      // mode has no server to refetch from, so it keeps everything.
      partialize: ({ hydrated, syncing, ...rest }) => (rest.mode === 'cloud' ? { ...rest, messages: [], invites: [] } : rest),
      onRehydrateStorage: () => () => useAppStore.setState({ hydrated: true }),
    },
  ),
);

// ---- selectors ----
/** "Mark myself busy" is on in the sample family; shared families wait for migration 0023 (issue #59, PR b). */
export const markBusyEnabled = (s: Pick<AppState, 'mode'>) => s.mode === 'demo';
export const useCurrentUser = () => useAppStore((s) => (s.currentUserId ? s.users[s.currentUserId] : undefined));
/** The signed-in person's appearance choice; 'system' follows the phone's setting. */
export const useThemePreference = (): ThemePreference =>
  useAppStore((s) => (s.currentUserId ? s.themeByUser[s.currentUserId] : undefined) ?? 'system');
export const useFamilyMembers = () => {
  const users = useAppStore((s) => s.users);
  const memberIds = useAppStore((s) => s.family?.memberIds);
  // Same array until someone actually changes, so screens don't redo their work on every tap.
  return useMemo(() => (memberIds ?? []).map((id) => users[id]).filter(Boolean), [users, memberIds]);
};

/** True when the signed-in person may edit/delete this event or reminder (kids and guests: only their own). */
export const useCanChangeItem = () => {
  const me = useAppStore((s) => (s.currentUserId ? s.users[s.currentUserId] : undefined));
  const meId = useAppStore((s) => s.currentUserId ?? undefined);
  const isGuest = useAppStore((s) => s.isGuest);
  const mode = useAppStore((s) => s.mode);
  const limited = isLimitedEditor(me, isGuest, mode);
  return (item: { createdBy?: string | null }) => canChangeItem(limited, meId, item);
};

/** True when the signed-in person may tick this reminder off: their own, or one assigned to them (kids and guests). */
export const useCanToggleReminder = () => {
  const me = useAppStore((s) => (s.currentUserId ? s.users[s.currentUserId] : undefined));
  const meId = useAppStore((s) => s.currentUserId ?? undefined);
  const isGuest = useAppStore((s) => s.isGuest);
  const mode = useAppStore((s) => s.mode);
  const limited = isLimitedEditor(me, isGuest, mode);
  return (r: { createdBy?: string | null; assignedMemberId?: string | null }) => canToggleReminder(limited, meId, r);
};
