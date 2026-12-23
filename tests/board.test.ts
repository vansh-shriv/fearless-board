import { describe, expect, it } from "vitest";
import { assign, evaluate, futureValue, gamesAfter, seriesPlan, suggest } from "../src/advisor";
import { champions, fromCsv, setEntry, toCsv } from "../src/pools";
import { act, blocked, current, isComplete, isOver, newSeries, nextGame, ORDER, restore, setWinner, spent, stepAt, taken, undo, type Series } from "../src/rules";
import { SAMPLE } from "../src/sample";

const all = champions(SAMPLE);
const fill = (series: Series): Series => {
  while (!isComplete(current(series))) series = act(series, all.find((c) => !blocked(series, c))!);
  return series;
};

describe("draft rules", () => {
  it("follows the tournament order", () => {
    expect(ORDER.map((s) => (s.side === "blue" ? "B" : "R")).join("")).toBe("BRBRBR" + "BRRBBR" + "RBRB" + "RBBR");
    expect(ORDER.filter((s) => s.kind === "ban")).toHaveLength(10);
    for (const side of ["blue", "red"]) expect(ORDER.filter((s) => s.kind === "pick" && s.side === side)).toHaveLength(5);
  });
  it("blocks picks from earlier games by either team, but frees bans", () => {
    const one = setWinner(fill(newSeries()), "us");
    const two = nextGame(one, "them");
    expect(taken(one.games[0]!, "pick")).toHaveLength(10);
    for (const c of taken(one.games[0]!, "pick")) { expect(blocked(two, c)).toBe("Picked in game 1."); expect(() => act(two, c)).toThrow(); }
    for (const c of taken(one.games[0]!, "ban")) expect(blocked(two, c)).toBeNull();
  });
  it("never repeats a champion in a draft and stops at 20 actions", () => {
    const done = fill(newSeries());
    expect(new Set(current(done).actions).size).toBe(20);
    expect(stepAt(current(done))).toBeNull();
    expect(() => act(done, "Anyone")).toThrow();
  });
  it("undoes across games and survives a save", () => {
    const one = setWinner(fill(newSeries()), "us");
    const two = act(nextGame(one, "them"), taken(one.games[0]!, "ban")[0]!);
    expect(undo(two)).toEqual(nextGame(one, "them"));
    expect(undo(undo(two)).games).toHaveLength(1);
    expect(restore(JSON.parse(JSON.stringify(two)))).toEqual(two);
  });
  it("refuses a saved series that breaks Fearless rules", () => {
    const one = setWinner(fill(newSeries()), "us");
    const pick = taken(one.games[0]!, "pick")[0]!;
    expect(restore({ games: [...one.games, { blue: "us", actions: [pick], winner: null }] })).toBeNull();
    expect(restore({ games: [{ blue: "us", actions: ["Azir", "Azir"], winner: null }] })).toBeNull();
    expect(restore("nonsense")).toBeNull();
  });
});

describe("advisor", () => {
  it("gives each pick its best role", () => {
    const { roles, total } = assign(SAMPLE.us, ["Azir", "Gnar", "Jinx"]);
    expect(Object.fromEntries(roles)).toEqual({ Azir: "Mid", Gnar: "Top", Jinx: "Bot" });
    expect(total).toBe(15);
  });
  it("values an uncontested champion more as a saved pick", () => {
    const player = { name: "P", pool: [{ champion: "A", comfort: 4, games: 1 }] };
    const rival = { name: "R", pool: [{ champion: "A", comfort: 5, games: 1 }] };
    expect(futureValue(player, [], () => false, 1)).toBe(4);
    expect(futureValue(player, [rival], () => false, 1)).toBe(2);
    expect(futureValue(player, [], () => false, 0)).toBe(0);
  });
  it("sees the board the same from both sides", () => {
    const mirrored = { us: SAMPLE.them, them: SAMPLE.us };
    expect(evaluate(mirrored, newSeries())).toBeCloseTo(-evaluate(SAMPLE, newSeries()));
  });
  it("prefers a contested pick over an equal one that can wait", () => {
    const pool = (names: string[]) => names.map((champion) => ({ champion, comfort: 4, games: 5 }));
    const teams = structuredClone(SAMPLE);
    teams.us.roster.Mid.pool = pool(["Shared", "Private", "Spare"]);
    teams.them.roster.Mid.pool = pool(["Shared", "Other1", "Other2"]);
    let series = newSeries();
    for (const c of ["Gwen", "Kennen", "Elise", "Annie", "Caitlyn", "Bard"]) series = act(series, c);
    const list = suggest(teams, series, 10, 2).map((s) => s.champion);
    const rank = (c: string) => (list.includes(c) ? list.indexOf(c) : 99);
    expect(rank("Shared")).toBeLessThan(rank("Private"));
  });
  it("settles tied bans by how much they hurt the other team", () => {
    const list = suggest(SAMPLE, newSeries()).map((s) => s.champion);
    expect(list).not.toContain("Aatrox"); // their top laner has two better champions open
    for (const c of list) expect(Math.max(...Object.values(SAMPLE.them.roster).map((p) => p.pool.find((e) => e.champion === c)?.comfort ?? 0))).toBeGreaterThanOrEqual(5);
  });
  it("suggests only legal champions through a full five-game series, each with reasons", () => {
    let series = newSeries();
    const winners = ["us", "them", "us", "them", "us"] as const;
    for (let g = 0; g < 5; g += 1) {
      while (!isComplete(current(series))) {
        const options = suggest(SAMPLE, series, 3, 2);
        expect(options.length).toBeGreaterThan(0);
        for (const o of options) { expect(blocked(series, o.champion)).toBeNull(); expect(o.reasons.length).toBeGreaterThan(0); }
        series = act(series, options[0]!.champion);
      }
      series = setWinner(series, winners[g]!);
      if (g < 4) series = nextGame(series, g % 2 ? "us" : "them");
    }
    expect(isOver(series)).toBe(true);
    const picks = series.games.flatMap((g) => taken(g, "pick"));
    expect(new Set(picks).size).toBe(picks.length);
    expect(spent(series).size).toBe(40);
  }, 60000);
  it("answers fast enough to use live", () => {
    const start = performance.now();
    suggest(SAMPLE, newSeries());
    console.log(`opening search: ${Math.round(performance.now() - start)} ms`);
    expect(performance.now() - start).toBeLessThan(4000);
  });
});

describe("plan for later games", () => {
  it("never uses a champion twice, or one that is gone", () => {
    const series = nextGame(setWinner(fill(newSeries()), "us"), "them");
    for (const team of ["us", "them"] as const) {
      const plan = seriesPlan(SAMPLE, series, team);
      const names = Object.values(plan).flat().flatMap((c) => (c ? [c.champion] : []));
      expect(new Set(names).size).toBe(names.length);
      for (const n of names) expect(spent(series).has(n)).toBe(false);
      for (const cells of Object.values(plan)) expect(cells).toHaveLength(gamesAfter(series));
    }
  });
});

describe("pools", () => {
  it("can finish five games even when each player has one champion", () => {
    const tiny = structuredClone(SAMPLE);
    for (const team of [tiny.us, tiny.them]) for (const p of Object.values(team.roster)) p.pool = p.pool.slice(0, 1);
    expect(champions(tiny).length).toBeGreaterThanOrEqual(50);
  });
  it("round-trips CSV", () => expect(fromCsv(toCsv(SAMPLE))).toEqual(SAMPLE));
  it("names the bad line", () => {
    expect(() => fromCsv(toCsv(SAMPLE).replace("Gnar,5", "Gnar,9"))).toThrow(/^Line 2: comfort/);
    expect(() => fromCsv("a,b")).toThrow(/first line/);
  });
  it("edits one player's pool", () => {
    const next = setEntry(SAMPLE, "us", "Mid", { champion: "Azir", comfort: 0 });
    expect(next.us.roster.Mid.pool.some((e) => e.champion === "Azir")).toBe(false);
    expect(SAMPLE.us.roster.Mid.pool.some((e) => e.champion === "Azir")).toBe(true);
  });
});
