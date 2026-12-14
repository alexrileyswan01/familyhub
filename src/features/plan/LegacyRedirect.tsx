import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { legacyPlanParams, type LegacyRoute } from './planLogic';

/**
 * Old links (the Today tab, /calendar, /reminders, saved notifications or shared deep links)
 * land on the Plan tab instead of a "page not found", keeping what they asked for.
 */
export function LegacyPlanRedirect({ from }: { from: LegacyRoute }) {
  const params = useLocalSearchParams();
  return <Redirect href={{ pathname: '/(tabs)/plan', params: legacyPlanParams(from, params) } as never} />;
}
