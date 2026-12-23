import { suggest, type Suggestion } from "./advisor";
import type { Teams } from "./pools";
import type { Series } from "./rules";
export interface Ask { id: number; teams: Teams; series: Series }
export interface Answer { id: number; suggestions: Suggestion[] }
self.onmessage = (event: MessageEvent<Ask>) => {
  const { id, teams, series } = event.data;
  self.postMessage({ id, suggestions: suggest(teams, series) } satisfies Answer);
};
