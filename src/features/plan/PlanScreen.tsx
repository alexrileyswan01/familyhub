import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Screen, Segmented } from '@/components/ui';
import { CalendarView, RoundButton, type CalendarRequest } from '@/features/calendar-reminders/CalendarView';
import { FindATimeCard } from './FindATime';
import { TodosView } from '@/features/calendar-reminders/TodosView';
import { planIntent, type PlanView } from './planLogic';
import { WhosFreeView } from './WhosFreeView';

/**
 * Plan: the family calendar, "Who's free?" and the to-do list in one tab, switched with Calendar | Who's free | To-dos.
 * It replaces the old Today tab and the separate Reminders screen.
 * Links: ?view=todos|free, ?new=event|todo (older ?new=1 means a new event), ?date=, ?title=.
 */
export default function PlanScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ view?: string; new?: string; date?: string; title?: string }>();
  const [view, setView] = useState<PlanView>(() => planIntent(params).view);
  const [showMonth, setShowMonth] = useState(false);
  const [calRequest, setCalRequest] = useState<CalendarRequest | null>(null);
  const [todoRequest, setTodoRequest] = useState<{ key: number } | null>(null);
  const counter = useRef(0);

  // Act on a link once, then clear it so coming back to the tab doesn't open the editor again.
  useEffect(() => {
    if (!params.view && !params.new && !params.date) return;
    const intent = planIntent(params);
    setView(intent.view);
    const key = ++counter.current;
    if (intent.open === 'todo') setTodoRequest({ key });
    else if (intent.open === 'event' || params.date) setCalRequest({ key, newEvent: intent.open === 'event', date: params.date, title: params.title });
    router.setParams({ view: undefined, new: undefined, date: undefined, title: undefined });
  }, [params.view, params.new, params.date]);

  const today = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  return (
    <Screen title="Plan" subtitle={today} right={view === 'calendar'
      ? <RoundButton icon={showMonth ? 'calendar' : 'calendar-outline'} label={showMonth ? 'Show the week' : 'Show the whole month'} onPress={() => setShowMonth(!showMonth)} />
      : undefined}>
      <Segmented value={view} onChange={setView} options={[{ id: 'calendar', label: 'Calendar' }, { id: 'free', label: 'Who’s free' }, { id: 'todos', label: 'To-dos' }]} />
      {/* Both stay mounted so switching back and forth keeps the picked day and filter. */}
      <View style={{ display: view === 'calendar' ? 'flex' : 'none' }}>
        {/* Hidden until the database has polls (migration 0021). */}
        <FindATimeCard />
        <CalendarView showMonth={showMonth} request={calRequest} />
      </View>
      <View style={{ display: view === 'todos' ? 'flex' : 'none' }}><TodosView request={todoRequest} /></View>
      {view === 'free' && <WhosFreeView onPlanDay={(day) => {
        // a new event on that day, at 6 PM as a friendly default
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 18);
        setView('calendar');
        setCalRequest({ key: ++counter.current, newEvent: true, date: at.toISOString() });
      }} />}
    </Screen>
  );
}
