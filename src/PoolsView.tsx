import { useState } from "react";
import { fromCsv, setEntry, toCsv, type Teams } from "./pools";
import { ROLES, type Role, type TeamId } from "./rules";
import { SAMPLE } from "./sample";

export function PoolsView({ teams, onChange }: { teams: Teams; onChange: (t: Teams) => void }) {
  const [message, setMessage] = useState("");
  const read = async (file: File | undefined) => {
    if (!file) return;
    try { onChange(fromCsv(await file.text())); setMessage(`Loaded ${file.name}.`); }
    catch (error) { setMessage(`Nothing changed. ${(error as Error).message}`); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(teams)], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "pools.csv" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <main className="pools">
      <div className="pool-tools">
        <label className="file">Load CSV<input type="file" accept=".csv,text/csv" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} /></label>
        <button onClick={download}>Save CSV</button>
        <button onClick={() => { onChange(SAMPLE); setMessage("Sample teams restored."); }}>Use sample teams</button>
        <p role="status">{message || "Comfort runs from 1 (emergency only) to 5 (signature). Everything stays in this browser."}</p>
      </div>
      {(["us", "them"] as const).map((id) => (
        <section key={id} aria-label={teams[id].name}>
          <label className="team-name">{id === "us" ? "Our team" : "Opponent"}
            <input value={teams[id].name} maxLength={40} onChange={(e) => onChange({ ...teams, [id]: { ...teams[id], name: e.target.value } })} /></label>
          <div className="columns">{ROLES.map((role) => <PoolColumn key={role} {...{ teams, id, role, onChange }} />)}</div>
        </section>
      ))}
    </main>
  );
}

function PoolColumn({ teams, id, role, onChange }: { teams: Teams; id: TeamId; role: Role; onChange: (t: Teams) => void }) {
  const [name, setName] = useState("");
  const player = teams[id].roster[role];
  const add = (event: React.FormEvent) => {
    event.preventDefault();
    const champion = name.trim();
    if (!champion || player.pool.some((e) => e.champion.toLowerCase() === champion.toLowerCase())) return;
    onChange(setEntry(teams, id, role, { champion, comfort: 3, games: 0 })); setName("");
  };
  return (
    <div><h3>{role} · {player.name}</h3>
      <ul>{player.pool.map((entry) => (
        <li key={entry.champion} className="rating"><label>{entry.champion}
          <select value={entry.comfort} aria-label={`${entry.champion} comfort for ${player.name}`}
            onChange={(e) => { const comfort = Number(e.target.value); if (comfort || player.pool.length > 1) onChange(setEntry(teams, id, role, comfort ? { ...entry, comfort } : { champion: entry.champion, comfort: 0 })); }}>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}
            {player.pool.length > 1 && <option value={0}>Remove</option>}
          </select></label></li>
      ))}</ul>
      <form onSubmit={add} className="add"><input aria-label={`Add a champion for ${player.name}`} placeholder="Champion" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} /><button>Add</button></form>
    </div>
  );
}
