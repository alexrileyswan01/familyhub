// The old Reminders screen: now Plan › To-dos.
import React from 'react';
import { LegacyPlanRedirect } from '@/features/plan/LegacyRedirect';
export default function RemindersRedirect() { return <LegacyPlanRedirect from="reminders" />; }
