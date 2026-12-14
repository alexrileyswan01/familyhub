// "Today" was the old name of the calendar tab: now part of Plan.
import React from 'react';
import { LegacyPlanRedirect } from '@/features/plan/LegacyRedirect';
export default function TodayRedirect() { return <LegacyPlanRedirect from="today" />; }
