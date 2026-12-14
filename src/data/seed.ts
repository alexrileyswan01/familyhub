import type {
  ConnectedRetailerAccount, EventRsvp, EventSlot, FamilyEvent, FamilySpace, GiftIdea, GiftingGroup, ReminderItem, User,
} from '@/types/models';
import { daysFromNow, nowISO } from '@/utils/id';

const mmdd = (offsetDays: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** The Rivera family. Dates are relative to today so the sample never goes stale. */
export function buildSampleFamily() {
  const users: User[] = [
    { id: 'u_maria', name: 'Maria', email: 'maria@example.com', avatarEmoji: '🌻', avatarColor: '#E07A5F', birthday: mmdd(9), relationship: 'Mom', role: 'admin', interests: ['gardening', 'mystery novels', 'coffee'] },
    { id: 'u_dan', name: 'Dan', email: 'dan@example.com', avatarEmoji: '🎸', avatarColor: '#8FB8DE', birthday: mmdd(41), relationship: 'Dad', role: 'admin', interests: ['grilling', 'guitar', 'hiking'] },
    { id: 'u_ava', name: 'Ava', avatarEmoji: '🎨', avatarColor: '#B5838D', birthday: mmdd(75), relationship: 'Daughter', role: 'member', interests: ['drawing', 'K-pop', 'skincare'] },
    { id: 'u_leo', name: 'Leo', avatarEmoji: '🦖', avatarColor: '#81B29A', birthday: mmdd(120), relationship: 'Son', role: 'kid', interests: ['dinosaurs', 'LEGO', 'soccer'] },
    { id: 'u_rosa', name: 'Grandma Rosa', avatarEmoji: '🌹', avatarColor: '#F2CC8F', birthday: mmdd(22), relationship: 'Grandma', role: 'member', interests: ['baking', 'crosswords', 'telenovelas'] },
    { id: 'u_joe', name: 'Grandpa Joe', avatarEmoji: '🎣', avatarColor: '#9C89B8', birthday: mmdd(200), relationship: 'Grandpa', role: 'member', interests: ['fishing', 'jazz', 'woodworking'] },
  ];

  const family: FamilySpace = {
    id: 'fam_rivera', name: 'The Rivera Family', memberIds: users.map((u) => u.id), inviteCode: 'RIVR26', createdAt: nowISO(),
  };

  const events: FamilyEvent[] = [
    { id: 'e1', familyId: family.id, title: "Maria's Birthday 🎂", kind: 'birthday', start: daysFromNow(9), allDay: true, assignedMemberIds: ['u_maria'], createdBy: 'u_dan' },
    { id: 'e2', familyId: family.id, title: 'Holiday dinner at Grandma’s', kind: 'holiday', start: daysFromNow(14, 17), allDay: false, assignedMemberIds: users.map((u) => u.id), notes: 'Bring the flan!', createdBy: 'u_rosa' },
    { id: 'e3', familyId: family.id, title: 'Gift exchange: buy by', kind: 'gift-deadline', start: daysFromNow(6), allDay: true, assignedMemberIds: users.map((u) => u.id), createdBy: 'u_maria' },
    { id: 'e4', familyId: family.id, title: 'Leo’s soccer game ⚽', kind: 'event', start: daysFromNow(2, 10), allDay: false, assignedMemberIds: ['u_leo', 'u_dan'], createdBy: 'u_dan' },
    { id: 'e5', familyId: family.id, title: "Grandma Rosa's Birthday 🌹", kind: 'birthday', start: daysFromNow(22), allDay: true, assignedMemberIds: ['u_rosa'], createdBy: 'u_maria' },
  ];

  // The holiday dinner shows off the bookable calendar: who's coming, and who's bringing what.
  const rsvps: EventRsvp[] = [
    { eventId: 'e2', memberId: 'u_rosa', status: 'going' },
    { eventId: 'e2', memberId: 'u_joe', status: 'going' },
    { eventId: 'e2', memberId: 'u_dan', status: 'going' },
    { eventId: 'e2', memberId: 'u_ava', status: 'maybe' },
    { eventId: 'e4', memberId: 'u_dan', status: 'going' },
    { eventId: 'e4', memberId: 'u_rosa', status: 'no' },
  ];
  const slots: EventSlot[] = [
    { id: 's1', eventId: 'e2', label: 'Turkey', position: 0, claimedById: 'u_rosa', createdBy: 'u_rosa' },
    { id: 's2', eventId: 'e2', label: 'Flan', position: 1, claimedById: 'u_maria', createdBy: 'u_rosa' },
    { id: 's3', eventId: 'e2', label: 'Tamales', position: 2, claimedById: 'u_joe', createdBy: 'u_rosa' },
    { id: 's4', eventId: 'e2', label: 'Drinks', position: 3, createdBy: 'u_rosa' },
    { id: 's5', eventId: 'e2', label: 'Dinner rolls', position: 4, createdBy: 'u_rosa' },
    { id: 's6', eventId: 'e4', label: 'Drive there', position: 0, claimedById: 'u_dan', createdBy: 'u_dan' },
    { id: 's7', eventId: 'e4', label: 'Drive home', position: 1, createdBy: 'u_dan' },
    { id: 's8', eventId: 'e4', label: 'Orange slices', position: 2, createdBy: 'u_dan' },
  ];

  const reminders: ReminderItem[] = [
    { id: 'r1', familyId: family.id, title: 'Order Grandma’s birthday flowers', dueAt: daysFromNow(18), recurrence: 'none', assignedMemberId: 'u_dan', shared: true, completed: false, createdBy: 'u_maria' },
    { id: 'r2', familyId: family.id, title: 'RSVP to the Chen holiday party', dueAt: daysFromNow(1, 18), recurrence: 'none', assignedMemberId: 'u_maria', shared: true, completed: false, createdBy: 'u_maria' },
    { id: 'r3', familyId: family.id, title: 'Wrap presents', dueAt: daysFromNow(12, 20), recurrence: 'none', shared: true, completed: false, createdBy: 'u_maria' },
    { id: 'r4', familyId: family.id, title: 'Call Grandpa Joe', dueAt: daysFromNow(3, 11), recurrence: 'weekly', assignedMemberId: 'u_ava', shared: true, completed: false, createdBy: 'u_maria' },
  ];

  const groups: GiftingGroup[] = [
    { id: 'g_mom', familyId: family.id, name: "Mom's Birthday", occasion: 'birthday', emoji: '🎂', date: daysFromNow(9), memberIds: ['u_dan', 'u_ava', 'u_leo', 'u_rosa', 'u_joe'], recipientIds: ['u_maria'], budgetCap: 150, createdBy: 'u_dan' },
    { id: 'g_swap', familyId: family.id, name: 'Family Gift Exchange', occasion: 'exchange', emoji: '🎁', date: daysFromNow(14), memberIds: users.map((u) => u.id), recipientIds: [], budgetCap: 40,
      exchange: { participantIds: users.map((u) => u.id), exclusionPairs: [['u_maria', 'u_dan'], ['u_rosa', 'u_joe']], budgetCap: 40 }, createdBy: 'u_maria' },
  ];

  const ideas: GiftIdea[] = [
    { id: 'i1', groupId: 'g_mom', forMemberId: 'u_maria', title: 'Pour-over coffee set', priceMin: 40, priceMax: 60, priority: 'high', retailer: 'amazon', link: 'https://www.amazon.com/dp/B000000000', claimedById: 'u_dan', purchased: false, addedById: 'u_dan', createdAt: nowISO() },
    { id: 'i2', groupId: 'g_mom', forMemberId: 'u_maria', title: 'Herb garden starter kit', priceMax: 35, priority: 'medium', retailer: 'target', purchased: false, addedById: 'u_ava', createdAt: nowISO() },
    { id: 'i3', groupId: 'g_mom', forMemberId: 'u_maria', title: 'Handmade card from Leo', notes: 'Glitter is non-negotiable', priority: 'high', purchased: true, claimedById: 'u_leo', addedById: 'u_leo', createdAt: nowISO() },
    { id: 'i4', forMemberId: 'u_leo', title: 'LEGO dinosaur fossil set', priceMin: 50, priceMax: 70, priority: 'high', retailer: 'target', purchased: false, addedById: 'u_leo', createdAt: nowISO() },
    { id: 'i5', forMemberId: 'u_ava', title: 'Alcohol marker set', priceMax: 45, priority: 'medium', retailer: 'amazon', purchased: false, addedById: 'u_ava', createdAt: nowISO() },
  ];

  const accounts: ConnectedRetailerAccount[] = [
    { id: 'acc_amz', userId: 'u_maria', retailer: 'amazon', displayName: 'Amazon (sandbox)', status: 'sandbox', connectedAt: nowISO() },
  ];

  return { users, family, events, reminders, rsvps, slots, groups, ideas, accounts, currentUserId: 'u_maria' };
}
