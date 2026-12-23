// Ranks bans and picks. A champion's worth is what it does in this game plus what it leaves
// for the rest of the series, for both teams.
import { champions, comfortOf, type Player, type Teams } from "./pools";
import { act, blocked, current, GAMES, isComplete, ORDER, other, ROLES, spent, stepAt, taken, teamOn, type Role, type Series, type TeamId } from "./rules";

/** How much one future game counts against this one. */
export const FUTURE_WEIGHT = 0.6;
/** A role still open is worth a little less than its best champion: it may be banned. */
const OPEN_ROLE = 0.9;

export interface Suggestion {
  champion: string;
  score: number;
  role: Role | null;
  player: string | null;
  comfort: number;
  games: number;
  /** What using it now takes from our later games, and from theirs. */
  costUs: number;
  costThem: number;
  theirComfort: number;
  reply: string | null;
  reasons: string[];
}

/** Best comfort total from giving each pick its own role. */
export function assign(team: Teams[TeamId], picks: string[]): { total: number; roles: Map<string, Role> } {
  const memo = new Map<number, { total: number; roles: [string, Role][] }>();
  const solve = (i: number, mask: number): { total: number; roles: [string, Role][] } => {
    if (i === picks.length) return { total: 0, roles: [] };
    const seen = memo.get(mask); // i always equals the number of roles in the mask
    if (seen) return seen;
    let best: { total: number; roles: [string, Role][] } | null = null;
    ROLES.forEach((role, r) => {
      if (mask & (1 << r)) return;
      const rest = solve(i + 1, mask | (1 << r));
      const total = comfortOf(team.roster[role], picks[i]!) + rest.total;
      if (!best || total > best.total) best = { total, roles: [[picks[i]!, role], ...rest.roles] };
    });
    memo.set(mask, best!);
    return best!;
  };
  const { total, roles } = solve(0, 0);
  return { total, roles: new Map(roles) };
}

/**
 * Expected comfort of a player's best champions over the games left. A champion the other
 * team also plays is less likely to still be there, so it is worth less saved up.
 */
export function futureValue(player: Player, rivals: Player[], gone: (c: string) => boolean, gamesLeft: number): number {
  if (gamesLeft <= 0) return 0;
  const values: number[] = [];
  for (const entry of player.pool) {
    if (gone(entry.champion)) continue;
    const contest = Math.max(0, ...rivals.map((r) => comfortOf(r, entry.champion))) / 5;
    values.push(entry.comfort * (1 - 0.5 * contest));
  }
  return values.sort((a, b) => b - a).slice(0, gamesLeft).reduce((sum, v) => sum + v, 0);
}

const rivalsOf = (teams: Teams, team: TeamId): Player[] => ROLES.map((r) => teams[other(team)].roster[r]);
export const gamesAfter = (series: Series): number => GAMES - series.games.length;

function teamValue(teams: Teams, series: Series, team: TeamId, used: Map<string, number>, weight: number): number {
  const game = current(series);
  const mine = taken(game, "pick", team);
  const picks = new Set(taken(game, "pick"));
  const unavailable = new Set(game.actions);
  const { total, roles } = assign(teams[team], mine);
  const filled = new Set(roles.values());
  let value = total;
  const rivals = rivalsOf(teams, team);
  for (const role of ROLES) {
    const player = teams[team].roster[role];
    if (!filled.has(role)) {
      const best = player.pool.find((e) => !used.has(e.champion) && !unavailable.has(e.champion));
      value += OPEN_ROLE * (best?.comfort ?? 0);
    }
    // Bans reset each game, so only picks reduce later games.
    value += weight * futureValue(player, rivals, (c) => used.has(c) || picks.has(c), gamesAfter(series));
  }
  return value;
}
/** Positive when the position favours us. */
export function evaluate(teams: Teams, series: Series, used = spent(series), weight = FUTURE_WEIGHT): number {
  return teamValue(teams, series, "us", used, weight) - teamValue(teams, series, "them", used, weight);
}

/** Treats rounding noise as a tie. */
const gap = (difference: number) => (Math.abs(difference) < 1e-9 ? 0 : difference);
const open = (teams: Teams, series: Series): string[] => champions(teams).filter((c) => !blocked(series, c));

/** The champions most worth looking at for the team to act, best first. */
function shortlist(teams: Teams, series: Series, used: Map<string, number>, limit: number, weight: number): { champion: string; next: Series; score: number }[] {
  const game = current(series);
  const actor = teamOn(game, stepAt(game)!.side);
  const sign = actor === "us" ? 1 : -1;
  const kind = stepAt(game)!.kind;
  return open(teams, series)
    .map((champion) => { const next = act(series, champion); return { champion, next, score: evaluate(teams, next, used, weight) }; })
    .sort((a, b) => gap(sign * (b.score - a.score)) || tieBreak(teams, actor, kind, b.champion) - tieBreak(teams, actor, kind, a.champion) || a.champion.localeCompare(b.champion))
    .slice(0, limit);
}

function search(teams: Teams, series: Series, used: Map<string, number>, depth: number, alpha: number, beta: number, weight: number): { score: number; line: string[] } {
  const game = current(series);
  if (depth === 0 || isComplete(game)) return { score: evaluate(teams, series, used, weight), line: [] };
  const maximize = teamOn(game, stepAt(game)!.side) === "us";
  let best = { score: maximize ? -Infinity : Infinity, line: [] as string[] };
  for (const { champion, next } of shortlist(teams, series, used, 6, weight)) {
    const result = search(teams, next, used, depth - 1, alpha, beta, weight);
    if (maximize ? result.score > best.score : result.score < best.score) best = { score: result.score, line: [champion, ...result.line] };
    if (maximize) alpha = Math.max(alpha, best.score); else beta = Math.min(beta, best.score);
    if (beta <= alpha) break;
  }
  return best;
}

const topComfort = (team: Teams[TeamId], champion: string) => Math.max(...ROLES.map((r) => comfortOf(team.roster[r], champion)));
/** Settles equal scores: hurt the other team more for a ban, suit this team more for a pick. */
function tieBreak(teams: Teams, actor: TeamId, kind: "ban" | "pick", champion: string): number {
  const mine = topComfort(teams[actor], champion); const theirs = topComfort(teams[other(actor)], champion);
  return kind === "ban" ? theirs - mine / 10 : mine + theirs / 10;
}

const one = (n: number) => n.toFixed(1);

/** The best actions for whichever team is about to act, with the reasons behind them. */
export function suggest(teams: Teams, series: Series, count = 3, depth = 3, weight = FUTURE_WEIGHT): Suggestion[] {
  const game = current(series);
  const step = stepAt(game);
  if (!step) return [];
  const actor = teamOn(game, step.side);
  const foe = other(actor);
  const sign = actor === "us" ? 1 : -1;
  const used = spent(series);
  const ranked = shortlist(teams, series, used, 10, weight)
    .map((item) => ({ ...item, found: search(teams, item.next, used, depth - 1, -Infinity, Infinity, weight) }))
    .sort((a, b) => gap(sign * (b.found.score - a.found.score)) || tieBreak(teams, actor, step.kind, b.champion) - tieBreak(teams, actor, step.kind, a.champion) || a.champion.localeCompare(b.champion));
  const base = ranked.length ? sign * ranked[Math.min(ranked.length, 10) - 1]!.found.score : 0;
  const later = gamesAfter(series);
  const pickedNow = new Set(taken(game, "pick"));

  const lossFor = (team: TeamId, champion: string) => ROLES.reduce((sum, role) => {
    const player = teams[team].roster[role];
    const gone = (c: string) => used.has(c) || pickedNow.has(c);
    const rivals = rivalsOf(teams, team);
    return sum + futureValue(player, rivals, gone, later) - futureValue(player, rivals, (c) => gone(c) || c === champion, later);
  }, 0);
  const bestFor = (team: TeamId, champion: string) => {
    const mine = taken(game, "pick", team);
    const filled = new Set(assign(teams[team], mine).roles.values());
    return ROLES.map((role) => ({ role, player: teams[team].roster[role], entry: teams[team].roster[role].pool.find((e) => e.champion === champion), filled: filled.has(role) }))
      .filter((x) => x.entry).sort((a, b) => Number(a.filled) - Number(b.filled) || b.entry!.comfort - a.entry!.comfort)[0];
  };

  return ranked.slice(0, count).map(({ champion, found }) => {
    const ours = bestFor(actor, champion);
    const theirs = bestFor(foe, champion);
    const reasons: string[] = [];
    let costUs = 0; let costThem = 0;
    if (step.kind === "pick") {
      if (ours) {
        reasons.push(`${ours.player.name} rates it ${ours.entry!.comfort}/5 over ${ours.entry!.games} games.`);
        const left = ours.player.pool.filter((e) => e.champion !== champion && e.comfort >= 4 && !used.has(e.champion) && !pickedNow.has(e.champion)).length;
        if (later > 0) reasons.push(left === 0 ? `${ours.player.name} has nothing rated 4 or higher after this.` : `${ours.player.name} keeps ${left} more rated 4 or higher for later games.`);
      } else reasons.push("Nobody on this team plays it, so this only takes it away.");
      costUs = lossFor(actor, champion); costThem = lossFor(foe, champion);
      if (theirs) reasons.push(later > 0
        ? `Takes it from ${theirs.player.name} (${theirs.entry!.comfort}/5) for the rest of the series.`
        : `Takes it from ${theirs.player.name} (${theirs.entry!.comfort}/5).`);
      else if (later > 0 && costUs > 0.05) reasons.push("The other team doesn't play it, so it could wait for a later game.");
    } else {
      if (theirs) {
        reasons.push(`${theirs.player.name} rates it ${theirs.entry!.comfort}/5 over ${theirs.entry!.games} games.`);
        const next = theirs.player.pool.find((e) => e.champion !== champion && !used.has(e.champion) && !game.actions.includes(e.champion));
        reasons.push(next ? `Their next best there is ${next.champion} (${next.comfort}/5).` : "That leaves them nothing else in that role.");
      } else reasons.push("The other team doesn't play it.");
      reasons.push(ours && !ours.filled ? `It also takes it from ${ours.player.name} (${ours.entry!.comfort}/5) this game.` : "It costs this team nothing this game.");
      if (later > 0) reasons.push("A ban lasts one game, so it can come back later.");
    }
    return {
      champion, score: Number(one(sign * found.score - base)),
      role: ours?.role ?? null, player: ours?.player.name ?? null, comfort: ours?.entry!.comfort ?? 0, games: ours?.entry!.games ?? 0,
      costUs, costThem, theirComfort: theirs?.entry!.comfort ?? 0,
      reply: found.line[0] ?? null, reasons,
    };
  });
}

/** Champions rated 4 or higher that each player still has for later games. */
export function depthLeft(teams: Teams, series: Series, team: TeamId): Record<Role, string[]> {
  const used = spent(series);
  const picked = new Set(taken(current(series), "pick"));
  return Object.fromEntries(ROLES.map((role) => [role, teams[team].roster[role].pool.filter((e) => e.comfort >= 4 && !used.has(e.champion) && !picked.has(e.champion)).map((e) => e.champion)])) as Record<Role, string[]>;
}
/**
 * One way to spread each player's best remaining champions over the games still to come.
 * Contested champions go first, because the other team may take them if they wait.
 */
export interface PlanCell { champion: string; comfort: number; contested: number }
export function seriesPlan(teams: Teams, series: Series, team: TeamId): Record<Role, (PlanCell | null)[]> {
  const used = spent(series);
  const picked = new Set(taken(current(series), "pick"));
  const later = gamesAfter(series);
  const rivals = rivalsOf(teams, team);
  // Two players can share a champion, so once one plan uses it the other can't.
  const planned = new Set<string>();
  return Object.fromEntries(ROLES.map((role) => {
    const cells = teams[team].roster[role].pool
      .filter((e) => !used.has(e.champion) && !picked.has(e.champion) && !planned.has(e.champion))
      .map((e) => ({ champion: e.champion, comfort: e.comfort, contested: Math.max(0, ...rivals.map((r) => comfortOf(r, e.champion))) }))
      .sort((a, b) => b.comfort - a.comfort || b.contested - a.contested).slice(0, later)
      .sort((a, b) => b.contested - a.contested || b.comfort - a.comfort);
    cells.forEach((c) => planned.add(c.champion));
    return [role, Array.from({ length: later }, (_, i) => cells[i] ?? null)];
  })) as Record<Role, (PlanCell | null)[]>;
}
export { ORDER };
