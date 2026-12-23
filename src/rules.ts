// Draft order, Fearless rules and series state. Pure functions: every change returns a new
// series, so undo is just an earlier value and the search can explore freely.
export const ROLES = ["Top", "Jungle", "Mid", "Bot", "Support"] as const;
export type Role = (typeof ROLES)[number];
export type Side = "blue" | "red";
export type TeamId = "us" | "them";
export type Kind = "ban" | "pick";
export interface Step { kind: Kind; side: Side }

const steps = (kind: Kind, order: string): Step[] =>
  [...order].map((s) => ({ kind, side: s === "B" ? "blue" : "red" }));

/** Standard tournament draft: 6 bans, 6 picks, 4 bans, 4 picks. */
export const ORDER: readonly Step[] = [
  ...steps("ban", "BRBRBR"), ...steps("pick", "BRRBBR"),
  ...steps("ban", "RBRB"), ...steps("pick", "RBBR"),
];
export const GAMES = 5;

export interface Game { blue: TeamId; actions: string[]; winner: TeamId | null }
export interface Series { games: Game[] }

export const newSeries = (): Series => ({ games: [{ blue: "us", actions: [], winner: null }] });
export const other = (team: TeamId): TeamId => (team === "us" ? "them" : "us");
export const teamOn = (game: Game, side: Side): TeamId => (side === "blue" ? game.blue : other(game.blue));
export const current = (series: Series): Game => series.games[series.games.length - 1]!;
export const stepAt = (game: Game): Step | null => ORDER[game.actions.length] ?? null;
export const isComplete = (game: Game): boolean => game.actions.length === ORDER.length;

export function taken(game: Game, kind: Kind, team?: TeamId): string[] {
  return game.actions.filter((_, i) => {
    const step = ORDER[i]!;
    return step.kind === kind && (!team || teamOn(game, step.side) === team);
  });
}

/** Champion to game number, for every pick by either team in a finished game. */
export function spent(series: Series): Map<string, number> {
  const used = new Map<string, number>();
  series.games.slice(0, -1).forEach((game, i) => {
    for (const champion of taken(game, "pick")) used.set(champion, i + 1);
  });
  return used;
}

/** Why a champion can't be chosen now, or null when it can. */
export function blocked(series: Series, champion: string): string | null {
  const game = current(series);
  if (isComplete(game)) return "This draft is finished.";
  const usedIn = spent(series).get(champion);
  if (usedIn) return `Picked in game ${usedIn}.`;
  const at = game.actions.indexOf(champion);
  if (at >= 0) return ORDER[at]!.kind === "ban" ? "Banned this game." : "Already picked.";
  return null;
}

const withGame = (series: Series, game: Game): Series => ({ games: [...series.games.slice(0, -1), game] });

export function act(series: Series, champion: string): Series {
  const reason = blocked(series, champion);
  if (reason) throw new Error(`${champion}: ${reason}`);
  const game = current(series);
  return withGame(series, { ...game, actions: [...game.actions, champion] });
}

/** Take back the last action, stepping into the previous game when this one is empty. */
export function undo(series: Series): Series {
  const game = current(series);
  if (game.actions.length) return withGame(series, { ...game, winner: null, actions: game.actions.slice(0, -1) });
  if (series.games.length === 1) return series;
  const back = { games: series.games.slice(0, -1) };
  return withGame(back, { ...current(back), winner: null });
}

export function setWinner(series: Series, winner: TeamId): Series {
  const game = current(series);
  if (!isComplete(game)) throw new Error("Finish the draft before recording a winner.");
  return withGame(series, { ...game, winner });
}

export function wins(series: Series, team: TeamId): number {
  return series.games.filter((g) => g.winner === team).length;
}
export const isOver = (series: Series): boolean => wins(series, "us") === 3 || wins(series, "them") === 3;

export function nextGame(series: Series, blue: TeamId): Series {
  if (!current(series).winner) throw new Error("Record who won this game first.");
  if (isOver(series)) throw new Error("The series is over.");
  return { games: [...series.games, { blue, actions: [], winner: null }] };
}
export function swapSides(series: Series): Series {
  const game = current(series);
  if (game.actions.length) throw new Error("Sides are fixed once the draft starts.");
  return withGame(series, { ...game, blue: other(game.blue) });
}

/** Check stored or imported data by replaying it, so an illegal series never loads. */
export function restore(value: unknown): Series | null {
  try {
    const games = (value as Series).games;
    if (!Array.isArray(games) || games.length < 1 || games.length > GAMES) return null;
    let series: Series | null = null;
    for (const raw of games) {
      if (raw.blue !== "us" && raw.blue !== "them") return null;
      series = series ? nextGame(series, raw.blue) : { games: [{ blue: raw.blue, actions: [], winner: null }] };
      for (const champion of raw.actions) {
        if (typeof champion !== "string") return null;
        series = act(series, champion);
      }
      if (raw.winner === "us" || raw.winner === "them") series = setWinner(series, raw.winner);
    }
    return series;
  } catch { return null; }
}
