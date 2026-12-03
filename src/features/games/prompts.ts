import type { User } from '@/types/models';

export interface TriviaQ { q: string; options: string[]; answer: number; fun?: string }

export const TRIVIA: TriviaQ[] = [
  { q: 'Which animal is known for building dams?', options: ['Otter', 'Beaver', 'Badger', 'Raccoon'], answer: 1 },
  { q: 'How many days are in a leap year?', options: ['364', '365', '366', '367'], answer: 2 },
  { q: 'What color do you get mixing blue and yellow?', options: ['Purple', 'Orange', 'Green', 'Brown'], answer: 2 },
  { q: 'Which planet is called the Red Planet?', options: ['Venus', 'Mars', 'Jupiter', 'Mercury'], answer: 1 },
  { q: 'What do bees make?', options: ['Milk', 'Honey', 'Silk', 'Wax only'], answer: 1, fun: 'They make wax too, but honey is the sweet answer!' },
  { q: 'How many legs does a spider have?', options: ['6', '8', '10', '12'], answer: 1 },
  { q: 'Which is the largest ocean?', options: ['Atlantic', 'Indian', 'Arctic', 'Pacific'], answer: 3 },
  { q: 'What is a baby kangaroo called?', options: ['Kid', 'Joey', 'Cub', 'Pup'], answer: 1 },
  { q: 'Which fruit has its seeds on the outside?', options: ['Strawberry', 'Banana', 'Apple', 'Grape'], answer: 0 },
  { q: 'How many sides does a hexagon have?', options: ['5', '6', '7', '8'], answer: 1 },
  { q: 'What gas do plants breathe in?', options: ['Oxygen', 'Helium', 'Carbon dioxide', 'Nitrogen'], answer: 2 },
  { q: 'Which instrument has 88 keys?', options: ['Guitar', 'Piano', 'Violin', 'Harp'], answer: 1 },
];

/** Questions about *this* family, generated from profiles: the crowd favorite. */
export function familyQuestions(members: User[]): TriviaQ[] {
  const withInterests = members.filter((m) => m.interests?.length);
  if (members.length < 3) return [];
  return withInterests.slice(0, 4).map((m) => {
    const others = members.filter((x) => x.id !== m.id).sort(() => Math.random() - 0.5).slice(0, 3);
    const options = [...others.map((o) => o.name), m.name].sort(() => Math.random() - 0.5);
    return { q: `Who in the family loves ${m.interests![0]}?`, options, answer: options.indexOf(m.name), fun: `${m.avatarEmoji} Go ${m.name}!` };
  });
}

export const WOULD_YOU_RATHER: [string, string][] = [
  ['Have a pet dragon 🐉', 'Have a pet unicorn 🦄'],
  ['Eat pancakes for every meal 🥞', 'Never eat pancakes again'],
  ['Be able to fly ✈️', 'Be invisible 👻'],
  ['Live by the beach 🏖️', 'Live in the mountains 🏔️'],
  ['Always be 10 minutes early ⏰', 'Always be 10 minutes late 🐢'],
  ['Talk to animals 🐶', 'Speak every language 🌍'],
  ['Have a snow day ❄️', 'Have a beach day ☀️'],
  ['Only whisper 🤫', 'Only shout 📢'],
  ['Have Grandma’s cooking every day 🍲', 'Eat at a fancy restaurant once a week 🍽️'],
  ['Go back in time to meet dinosaurs 🦕', 'Go to the future to meet robots 🤖'],
];

export const EMOJI_PUZZLES: { emoji: string; answer: string; hint: string; category: string }[] = [
  { emoji: '🎄🎅🎁', answer: 'christmas', hint: 'December 25th', category: 'Holiday' },
  { emoji: '🎃👻🍬', answer: 'halloween', hint: 'Trick or treat!', category: 'Holiday' },
  { emoji: '🦃🥧🍂', answer: 'thanksgiving', hint: 'Gobble gobble', category: 'Holiday' },
  { emoji: '🎂🎈🎉', answer: 'birthday', hint: 'Make a wish', category: 'Celebration' },
  { emoji: '⛄❄️☃️', answer: 'snowman', hint: 'Carrot nose', category: 'Winter' },
  { emoji: '🌧️🌈☀️', answer: 'rainbow', hint: 'After the storm', category: 'Nature' },
  { emoji: '🍕🧀🍅', answer: 'pizza', hint: 'Friday night dinner', category: 'Food' },
  { emoji: '🐝🍯', answer: 'honey', hint: 'Sweet and sticky', category: 'Food' },
  { emoji: '🌻🌞', answer: 'sunflower', hint: 'It follows the sun', category: 'Nature' },
  { emoji: '🍪🥛🎅', answer: 'cookies and milk', hint: 'A snack left out on Dec 24', category: 'Holiday' },
  { emoji: '🏰👸🐸', answer: 'princess and the frog', hint: 'A kiss changes everything', category: 'Story' },
  { emoji: '🔥🌭🏕️', answer: 'campfire', hint: 'S’mores time', category: 'Outdoors' },
];

export const normalize = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\b(the|a|an)\b/g, '').replace(/\s+/g, ' ').trim();

export const MEMORY_DECKS = {
  Holiday: ['🎄', '🎁', '⛄', '🦌', '🍪', '🔔', '🕯️', '❄️'],
  Family: ['🏡', '🐶', '🍰', '🎈', '🧸', '🌻', '🎨', '⚽'],
};
