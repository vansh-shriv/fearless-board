// Does planning for the whole series help? The same advisor plays itself, once weighing
// later games and once looking only at the current one, on made-up teams. Each matchup is
// played four times, swapping who plans ahead and who starts on blue side, so neither
// better pools nor side can explain the result.
//   npm run bench -- 40
import { assign, FUTURE_WEIGHT, suggest } from "../src/advisor";
import { champions, type Player, type Roster, type Teams } from "../src/pools";
import { act, current, isComplete, newSeries, ROLES, stepAt, swapSides, taken, teamOn, type Series, type TeamId } from "../src/rules";
import { SAMPLE } from "../src/sample";

const matchups = Number(process.argv[2] ?? 30);
let seed = 20261224;
const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function player(role: (typeof ROLES)[number]): Player {
  const names = champions(SAMPLE, role).map((c) => [random(), c] as const).sort((a, b) => a[0] - b[0]).slice(0, 6 + Math.floor(random() * 3));
  const comfort = [5, 5, 4, 4, 4, 3, 3, 2];
  return { name: role, pool: names.map(([, champion], i) => ({ champion, comfort: comfort[i]!, games: 5 })) };
}
const roster = (): Roster => Object.fromEntries(ROLES.map((r) => [r, player(r)])) as unknown as Roster;

/** Comfort of the final lineups in each game: the planner's total minus the other's. */
function play(teams: Teams, planner: TeamId, start: "us" | "them"): number[] {
  let series: Series = start === "us" ? newSeries() : swapSides(newSeries());
  const edges: number[] = [];
  for (let g = 0; g < 5; g += 1) {
    while (!isComplete(current(series))) {
      const team = teamOn(current(series), stepAt(current(series))!.side);
      series = act(series, suggest(teams, series, 1, 2, team === planner ? FUTURE_WEIGHT : 0)[0]!.champion);
    }
    const game = current(series);
    const total = (id: TeamId) => assign(teams[id], taken(game, "pick", id)).total;
    edges.push(total(planner) - total(planner === "us" ? "them" : "us"));
    // All five games are played, whoever would have won, to see the late ones too.
    const blue: TeamId = game.blue === "us" ? "them" : "us";
    series = { games: [...series.games.slice(0, -1), { ...game, winner: g % 2 ? "us" : "them" }, ...(g < 4 ? [{ blue, actions: [], winner: null }] : [])] };
  }
  return edges;
}
const rows: number[][] = [];
for (let m = 0; m < matchups; m += 1) {
  const teams: Teams = { us: { name: "A", roster: roster() }, them: { name: "B", roster: roster() } };
  const runs = (["us", "them"] as const).flatMap((p) => (["us", "them"] as const).map((s) => play(teams, p, s)));
  rows.push([0, 1, 2, 3, 4].map((g) => runs.reduce((sum, r) => sum + r[g]!, 0) / runs.length));
}
const describe = (values: number[]) => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length - 1));
  const half = (1.96 * sd) / Math.sqrt(values.length);
  return `${mean >= 0 ? "+" : ""}${mean.toFixed(2)}  (95% interval ${(mean - half).toFixed(2)} to ${(mean + half).toFixed(2)})`;
};
console.log(`${matchups} made-up matchups, 4 series each. Comfort points per game, out of 25, planner minus non-planner:`);
for (let g = 0; g < 5; g += 1) console.log(`Game ${g + 1}: ${describe(rows.map((r) => r[g]!))}`);
console.log(`Series:  ${describe(rows.map((r) => r.reduce((a, b) => a + b, 0)))}`);
