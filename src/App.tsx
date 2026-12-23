import { useEffect, useMemo, useRef, useState } from "react";
import { assign, depthLeft, gamesAfter, seriesPlan, type Suggestion } from "./advisor";
import { PoolsView } from "./PoolsView";
import { champions, comfortOf, fromCsv, toCsv, type Teams } from "./pools";
import { act, blocked, current, isComplete, isOver, newSeries, nextGame, ORDER, other, restore, ROLES, setWinner, spent, stepAt, swapSides, taken, teamOn, undo, wins, type Role, type Series, type Side, type TeamId } from "./rules";
import { SAMPLE } from "./sample";
import type { Answer, Ask } from "./worker";

const SERIES_KEY = "fearless-series"; const TEAMS_KEY = "fearless-teams";
function load(): { series: Series; teams: Teams } {
  let series: Series | null = null; let teams = SAMPLE;
  try { series = restore(JSON.parse(localStorage.getItem(SERIES_KEY) ?? "null")); } catch { /* start fresh */ }
  try { const csv = localStorage.getItem(TEAMS_KEY); if (csv) teams = fromCsv(csv); } catch { /* use the sample */ }
  return { series: series ?? newSeries(), teams };
}
function save(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* still works, unsaved */ } }

function useSuggestions(teams: Teams, series: Series): Suggestion[] | null {
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  const [answer, setAnswer] = useState<{ key: Series; list: Suggestion[] } | null>(null);
  const asked = useRef<Series>(series);
  useEffect(() => {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (event: MessageEvent<Answer>) => {
      if (event.data.id === latest.current) setAnswer({ key: asked.current, list: event.data.suggestions });
    };
    worker.current = w;
    return () => w.terminate();
  }, []);
  useEffect(() => {
    latest.current += 1; asked.current = series; setAnswer(null);
    worker.current?.postMessage({ id: latest.current, teams, series } satisfies Ask);
  }, [teams, series]);
  return answer?.key === series ? answer.list : null;
}

export function App() {
  const [initial] = useState(load);
  const [series, setSeries] = useState(initial.series);
  const [teams, setTeams] = useState(initial.teams);
  const [view, setView] = useState<"draft" | "pools">("draft");
  const [filter, setFilter] = useState("");
  const suggestions = useSuggestions(teams, series);
  useEffect(() => save(SERIES_KEY, JSON.stringify(series)), [series]);
  useEffect(() => save(TEAMS_KEY, toCsv(teams)), [teams]);

  const game = current(series);
  const step = stepAt(game);
  const actor = step ? teamOn(game, step.side) : null;
  const choose = (champion: string) => { if (!blocked(series, champion)) { setSeries(act(series, champion)); setFilter(""); } };
  const isSample = teams === SAMPLE || toCsv(teams) === toCsv(SAMPLE);

  return (
    <>
      <header className="top">
        <h1>Fearless Board</h1>
        <SeriesStrip series={series} teams={teams} />
        <nav aria-label="Views">
          <button className="tab" aria-pressed={view === "draft"} onClick={() => setView("draft")}>Draft</button>
          <button className="tab" aria-pressed={view === "pools"} onClick={() => setView("pools")}>Champion pools</button>
          <button className="tab" onClick={() => window.print()}>Print sheet</button>
        </nav>
      </header>
      {isSample && <p className="sample">Sample data: these teams, players and ratings are made up. Add your own under Champion pools.</p>}
      {view === "pools" ? <PoolsView teams={teams} onChange={setTeams} /> : (
        <main className="draft">
          <SidePanel side="blue" {...{ series, teams }} />
          <section className="middle" aria-label="Draft">
            <div className={`turn ${step?.side ?? "done"}`}>
              <p aria-live="polite">{step && actor
                ? <><strong>{teams[actor].name}</strong> to {step.kind}<span className="count"> · step {game.actions.length + 1} of {ORDER.length}</span></>
                : isOver(series) ? <strong>{teams[wins(series, "us") === 3 ? "us" : "them"].name} win the series</strong> : <strong>Draft complete</strong>}</p>
              <div className="turn-tools">
                {game.actions.length === 0 && <button onClick={() => setSeries(swapSides(series))}>Swap sides</button>}
                <button onClick={() => setSeries(undo(series))} disabled={series.games.length === 1 && !game.actions.length}>Undo</button>
                <button onClick={() => { if (window.confirm("Clear this series and start again?")) setSeries(newSeries()); }}>New series</button>
              </div>
            </div>
            {isComplete(game)
              ? <AfterDraft {...{ series, teams }} onChange={setSeries} />
              : <Advice list={suggestions} teams={teams} actor={actor!} kind={step!.kind} later={gamesAfter(series)} onChoose={choose} />}
            {gamesAfter(series) > 0 && !isOver(series) && <Plan {...{ series, teams }} />}
            <Ledger {...{ series, teams, filter }} setFilter={setFilter} onChoose={choose} />
          </section>
          <SidePanel side="red" {...{ series, teams }} />
        </main>
      )}
      <PrintSheet {...{ series, teams }} />
    </>
  );
}

function SeriesStrip({ series, teams }: { series: Series; teams: Teams }) {
  return (
    <ol className="strip" aria-label="Series">
      {Array.from({ length: 5 }, (_, i) => {
        const game = series.games[i];
        const now = i === series.games.length - 1;
        return <li key={i} className={now ? "now" : ""}><b>Game {i + 1}</b> {game?.winner ? `${teams[game.winner].name} won` : now ? "drafting" : ""}</li>;
      })}
    </ol>
  );
}

function SidePanel({ side, series, teams }: { side: Side; series: Series; teams: Teams }) {
  const game = current(series);
  const id = teamOn(game, side);
  const picks = taken(game, "pick", id);
  const bans = taken(game, "ban", id);
  const { roles } = assign(teams[id], picks);
  const byRole = new Map([...roles].map(([champion, role]) => [role, champion]));
  const left = depthLeft(teams, series, id);
  const later = gamesAfter(series);
  return (
    <aside className={`side ${side}`} aria-label={`${teams[id].name}, ${side} side`}>
      <h2>{teams[id].name}<small>{side} side{id === "us" ? ", us" : ""}</small></h2>
      <p className="bans">Bans: {bans.length ? bans.join(", ") : "none yet"}</p>
      <ul>
        {ROLES.map((role) => {
          const champion = byRole.get(role);
          const player = teams[id].roster[role];
          const short = later > 0 && left[role].length < later;
          return (
            <li key={role}>
              <span className="who">{role} · {player.name}</span>
              <span className={champion ? "champ" : "champ empty"}>{champion ?? "Open"}</span>
              {champion && <span className="rate">{comfortOf(player, champion) || "not in pool"}{comfortOf(player, champion) ? "/5" : ""}</span>}
              {later > 0 && <span className={short ? "left short" : "left"}>{left[role].length} strong {left[role].length === 1 ? "pick" : "picks"} left for {later} more {later === 1 ? "game" : "games"}</span>}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

function Advice({ list, teams, actor, kind, later, onChoose }: { list: Suggestion[] | null; teams: Teams; actor: TeamId; kind: "ban" | "pick"; later: number; onChoose: (c: string) => void }) {
  return (
    <section className="advice" aria-label="Suggestions" aria-busy={!list}>
      <h2>Best {kind}s for {teams[actor].name}</h2>
      {!list ? <p className="wait">Looking ahead…</p> : (
        <ol>
          {list.map((s) => (
            <li key={s.champion}>
              <button onClick={() => onChoose(s.champion)} aria-label={`${kind === "ban" ? "Ban" : "Pick"} ${s.champion}`}><span>{s.champion}</span><small>{kind === "ban" ? "Ban" : s.role ?? "Pick"}</small></button>
              <ul>{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              {kind === "pick" && later > 0 && (
                <dl>
                  <div><dt>Costs {teams[actor].name} later</dt><dd>{s.costUs.toFixed(1)}</dd></div>
                  <div><dt>Costs {teams[other(actor)].name} later</dt><dd>{s.costThem.toFixed(1)}</dd></div>
                </dl>
              )}
              {s.reply && <p className="reply">Likely next: {s.reply}</p>}
            </li>
          ))}
        </ol>
      )}
      {kind === "pick" && later > 0 && <p className="hint">Later cost is the expected comfort points, out of 5 per game, lost over the {later === 1 ? "last game" : `${later} games left`}.</p>}
    </section>
  );
}

function AfterDraft({ series, teams, onChange }: { series: Series; teams: Teams; onChange: (s: Series) => void }) {
  const game = current(series);
  if (isOver(series)) return <p className="after">Use Print sheet to keep every draft from this series.</p>;
  if (!game.winner) return (
    <div className="after"><h2>Who won game {series.games.length}?</h2>
      {(["us", "them"] as const).map((id) => <button key={id} onClick={() => onChange(setWinner(series, id))}>{teams[id].name}</button>)}
    </div>
  );
  return (
    <div className="after"><h2>Who takes blue side in game {series.games.length + 1}?</h2>
      {(["us", "them"] as const).map((id) => <button key={id} onClick={() => onChange(nextGame(series, id))}>{teams[id].name}</button>)}
    </div>
  );
}

function Plan({ series, teams }: { series: Series; teams: Teams }) {
  const [team, setTeam] = useState<TeamId>("us");
  const plan = useMemo(() => seriesPlan(teams, series, team), [teams, series, team]);
  const first = series.games.length + 1;
  return (
    <section className="plan" aria-label="Plan for later games">
      <div className="ledger-head"><h2>If you save champions for later</h2>
        <div role="group" aria-label="Team">{(["us", "them"] as const).map((id) => <button key={id} className="tab" aria-pressed={team === id} onClick={() => setTeam(id)}>{teams[id].name}</button>)}</div></div>
      <p className="hint">Each player's best remaining champions, contested ones first. An underline means {teams[other(team)].name} plays it too, so it may not last.</p>
      <div className="scroll"><table><thead><tr><th scope="col">Role</th>{plan.Top.map((_, i) => <th scope="col" key={i}>Game {first + i}</th>)}</tr></thead>
        <tbody>{ROLES.map((role) => <tr key={role}><th scope="row">{role}</th>{plan[role].map((cell, i) => (
          <td key={i} className={!cell ? "gap" : cell.comfort <= 3 ? "weak" : ""}>{cell ? <><span className={cell.contested ? "contested" : ""}>{cell.champion}</span> <small>{cell.comfort}/5</small></> : "Nothing left"}</td>))}</tr>)}</tbody></table></div>
    </section>
  );
}

/** Every champion by role. Used ones stay in place, struck through, with their game. */
function Ledger({ series, teams, filter, setFilter, onChoose }: { series: Series; teams: Teams; filter: string; setFilter: (f: string) => void; onChoose: (c: string) => void }) {
  const used = useMemo(() => spent(series), [series]);
  const game = current(series);
  const query = filter.trim().toLowerCase();
  const rated = (role: Role, champion: string) => [comfortOf(teams.us.roster[role], champion), comfortOf(teams.them.roster[role], champion)] as const;
  return (
    <section className="ledger" aria-label="Champions">
      <div className="ledger-head"><h2>Champions</h2>
        <label>Find <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} /></label></div>
      <p className="hint">The two numbers are comfort out of 5: {teams.us.name}, then {teams.them.name}.</p>
      <div className="columns">
        {ROLES.map((role) => {
          const names = champions(teams, role).filter((c) => c.toLowerCase().includes(query))
            .sort((a, b) => Math.max(...rated(role, b)) - Math.max(...rated(role, a)) || a.localeCompare(b));
          return (
            <div key={role}><h3>{role}</h3>
              {names.length === 0 && <p className="none">No match</p>}
              <ul>{names.map((champion) => {
                const reason = blocked(series, champion);
                const gameUsed = used.get(champion);
                const at = game.actions.indexOf(champion);
                const [us, them] = rated(role, champion);
                const state = gameUsed ? `G${gameUsed}` : at >= 0 ? (ORDER[at]!.kind === "ban" ? "Ban" : "Pick") : "";
                return (
                  <li key={champion}><button className={gameUsed ? "spent" : at >= 0 ? "now" : ""} disabled={!!reason} title={reason ?? undefined} onClick={() => onChoose(champion)}>
                    <span className="name">{champion}</span>
                    {state ? <span className="state">{state}</span> : <span className="pair" aria-label={`${teams.us.name} ${us}, ${teams.them.name} ${them}`}><i>{us || "–"}</i><i>{them || "–"}</i></span>}
                  </button></li>
                );
              })}</ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function PrintSheet({ series, teams }: { series: Series; teams: Teams }) {
  const left = { us: depthLeft(teams, series, "us"), them: depthLeft(teams, series, "them") };
  return (
    <article className="sheet">
      <h1>{teams.us.name} v {teams.them.name}</h1>
      <table><thead><tr><th>Game</th><th>Team</th><th>Bans</th><th>Picks</th><th>Result</th></tr></thead>
        <tbody>{series.games.flatMap((game, i) => (["blue", "red"] as const).map((side) => {
          const id = teamOn(game, side);
          const { roles } = assign(teams[id], taken(game, "pick", id));
          return <tr key={`${i}${side}`}><td>{side === "blue" ? i + 1 : ""}</td><td>{teams[id].name} ({side})</td><td>{taken(game, "ban", id).join(", ")}</td>
            <td>{[...roles].sort((a, b) => ROLES.indexOf(a[1]) - ROLES.indexOf(b[1])).map(([c, r]) => `${r}: ${c}`).join(", ")}</td><td>{game.winner === id ? "Won" : ""}</td></tr>;
        }))}</tbody></table>
      <h2>Strong picks still available (rated 4 or 5)</h2>
      <table><thead><tr><th>Role</th><th>{teams.us.name}</th><th>{teams.them.name}</th></tr></thead>
        <tbody>{ROLES.map((role) => <tr key={role}><td>{role}</td><td>{left.us[role].join(", ") || "None"}</td><td>{left.them[role].join(", ") || "None"}</td></tr>)}</tbody></table>
    </article>
  );
}
