import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { buildSampleFamily } from '@/data/seed';
import type {
  ChatMessage, ConnectedRetailerAccount, FamilyEvent, FamilyInvite, FamilyRole, FamilySpace,
  GameSession, GiftAssignment, GiftIdea, GiftingGroup, ID, InviteChannel, ReminderItem, User,
} from '@/types/models';
import { makeId, makeInviteCode, nowISO } from '@/utils/id';
import { avatarPalette, ThemePreference } from '@/theme';

type Draft<T> = Omit<T, 'id' | 'familyId' | 'createdBy' | 'createdAt' | 'addedById'>;

interface AppState {
  // auth
  currentUserId: ID | null;
  hydrated: boolean;
  // family
  users: Record<ID, User>;
  family: FamilySpace | null;
  invites: FamilyInvite[];
  // calendar & reminders
  events: FamilyEvent[];
  reminders: ReminderItem[];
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
  signOut: () => void;
  loadSampleFamily: () => void;
  resetAll: () => void;

  createFamily: (name: string) => void;
  joinFamily: (code: string) => boolean;
  addMember: (m: Omit<User, 'id' | 'avatarColor'> & { avatarColor?: string }) => ID;
  updateMember: (id: ID, patch: Partial<User>) => void;
  createInvite: (channel: InviteChannel, role: FamilyRole, sentTo?: string) => FamilyInvite;

  addEvent: (e: Draft<FamilyEvent>) => FamilyEvent;
  updateEvent: (id: ID, patch: Partial<FamilyEvent>) => void;
  deleteEvent: (id: ID) => void;

  addReminder: (r: Draft<ReminderItem>) => ReminderItem;
  updateReminder: (id: ID, patch: Partial<ReminderItem>) => void;
  toggleReminder: (id: ID) => void;
  deleteReminder: (id: ID) => void;

  addGroup: (g: Draft<GiftingGroup>) => GiftingGroup;
  updateGroup: (id: ID, patch: Partial<GiftingGroup>) => void;
  deleteGroup: (id: ID) => void;
  addIdea: (i: Draft<GiftIdea>) => GiftIdea;
  updateIdea: (id: ID, patch: Partial<GiftIdea>) => void;
  deleteIdea: (id: ID) => void;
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
  currentUserId: null, users: {}, family: null, invites: [], events: [], reminders: [], groups: [],
  ideas: [], assignments: [], accounts: [], messages: [], sessions: [],
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      const me = () => get().currentUserId ?? 'anonymous';
      const famId = () => get().family?.id ?? 'local';

      return {
        ...empty,
        hydrated: false,
        themeByUser: {},

        signIn: ({ name, email }) => {
          const existing = Object.values(get().users).find((u) => email && u.email === email);
          if (existing) return set({ currentUserId: existing.id });
          const id = makeId('u');
          const user: User = { id, name, email, avatarEmoji: '😊', avatarColor: avatarPalette[0], role: 'admin' };
          set((s) => ({ users: { ...s.users, [id]: user }, currentUserId: id }));
        },
        signOut: () => set({ currentUserId: null }),

        loadSampleFamily: () => {
          const seed = buildSampleFamily();
          set({
            ...empty,
            users: Object.fromEntries(seed.users.map((u) => [u.id, u])),
            family: seed.family, events: seed.events, reminders: seed.reminders, groups: seed.groups,
            ideas: seed.ideas, accounts: seed.accounts, currentUserId: seed.currentUserId,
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
          return id;
        },
        updateMember: (id, patch) => set((s) => ({ users: { ...s.users, [id]: { ...s.users[id], ...patch } } })),
        createInvite: (channel, role, sentTo) => {
          const invite: FamilyInvite = {
            id: makeId('inv'), familyId: famId(), code: makeInviteCode(), channel, role, sentTo,
            createdAt: nowISO(), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(), status: 'pending',
          };
          set((s) => ({ invites: [invite, ...s.invites] }));
          return invite;
        },

        addEvent: (e) => {
          const event: FamilyEvent = { ...e, id: makeId('evt'), familyId: famId(), createdBy: me() };
          set((s) => ({ events: [...s.events, event] }));
          return event;
        },
        updateEvent: (id, patch) => set((s) => ({ events: s.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
        deleteEvent: (id) => set((s) => ({ events: s.events.filter((e) => e.id !== id) })),

        addReminder: (r) => {
          const reminder: ReminderItem = { ...r, id: makeId('rem'), familyId: famId(), createdBy: me() };
          set((s) => ({ reminders: [...s.reminders, reminder] }));
          return reminder;
        },
        updateReminder: (id, patch) => set((s) => ({ reminders: s.reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
        toggleReminder: (id) => set((s) => ({ reminders: s.reminders.map((r) => (r.id === id ? { ...r, completed: !r.completed } : r)) })),
        deleteReminder: (id) => set((s) => ({ reminders: s.reminders.filter((r) => r.id !== id) })),

        addGroup: (g) => {
          const group: GiftingGroup = { ...g, id: makeId('grp'), familyId: famId(), createdBy: me() };
          set((s) => ({ groups: [...s.groups, group] }));
          return group;
        },
        updateGroup: (id, patch) => set((s) => ({ groups: s.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) })),
        deleteGroup: (id) => set((s) => ({
          groups: s.groups.filter((g) => g.id !== id),
          ideas: s.ideas.filter((i) => i.groupId !== id),
          assignments: s.assignments.filter((a) => a.groupId !== id),
        })),
        addIdea: (i) => {
          const idea: GiftIdea = { ...i, id: makeId('idea'), addedById: me(), createdAt: nowISO() };
          set((s) => ({ ideas: [idea, ...s.ideas] }));
          return idea;
        },
        updateIdea: (id, patch) => set((s) => ({ ideas: s.ideas.map((i) => (i.id === id ? { ...i, ...patch } : i)) })),
        deleteIdea: (id) => set((s) => ({ ideas: s.ideas.filter((i) => i.id !== id) })),
        toggleClaim: (id) => set((s) => ({
          ideas: s.ideas.map((i) => {
            if (i.id !== id) return i;
            if (i.claimedById === me()) return { ...i, claimedById: undefined, purchased: false };
            if (i.claimedById) return i; // claimed by someone else
            return { ...i, claimedById: me() };
          }),
        })),

        setAssignments: (groupId, pairs) => set((s) => ({
          assignments: [
            ...s.assignments.filter((a) => a.groupId !== groupId),
            ...pairs.map((p) => ({ id: makeId('asg'), groupId, ...p, revealed: false, createdAt: nowISO() })),
          ],
          groups: s.groups.map((g) => (g.id === groupId && g.exchange ? { ...g, exchange: { ...g.exchange, drawnAt: nowISO() } } : g)),
        })),
        revealAssignment: (id) => set((s) => ({ assignments: s.assignments.map((a) => (a.id === id ? { ...a, revealed: true } : a)) })),
        clearAssignments: (groupId) => set((s) => ({
          assignments: s.assignments.filter((a) => a.groupId !== groupId),
          groups: s.groups.map((g) => (g.id === groupId && g.exchange ? { ...g, exchange: { ...g.exchange, drawnAt: undefined } } : g)),
        })),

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
      partialize: ({ hydrated, ...rest }) => rest,
      onRehydrateStorage: () => () => useAppStore.setState({ hydrated: true }),
    },
  ),
);

// ---- selectors ----
export const useCurrentUser = () => useAppStore((s) => (s.currentUserId ? s.users[s.currentUserId] : undefined));
/** The signed-in person's appearance choice; 'system' follows the phone's setting. */
export const useThemePreference = (): ThemePreference =>
  useAppStore((s) => (s.currentUserId ? s.themeByUser[s.currentUserId] : undefined) ?? 'system');
export const useFamilyMembers = () => {
  const users = useAppStore((s) => s.users);
  const family = useAppStore((s) => s.family);
  return (family?.memberIds ?? []).map((id) => users[id]).filter(Boolean);
};
