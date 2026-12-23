import { ROLES, type Role, type TeamId } from "./rules";

/** How well a player plays a champion: comfort 1 (emergency) to 5 (signature). */
export interface Entry { champion: string; comfort: number; games: number }
export interface Player { name: string; pool: Entry[] }
export type Roster = Record<Role, Player>;
export interface Team { name: string; roster: Roster }
export type Teams = Record<TeamId, Team>;

export const comfortOf = (player: Player, champion: string): number =>
  player.pool.find((e) => e.champion === champion)?.comfort ?? 0;

/**
 * Champions the board always offers, rated or not, so a long series never runs out of legal
 * choices, however small the loaded pools are: five Fearless drafts can use 50.
 */
export const RESERVE: Record<Role, string[]> = {
  Top: ["Aatrox", "Ambessa", "Camille", "Gnar", "Gwen", "Jax", "K'Sante", "Kennen", "Ornn", "Poppy", "Renekton", "Rumble", "Shen", "Sion", "Yorick"],
  Jungle: ["Elise", "Jarvan IV", "Kindred", "Lillia", "Maokai", "Nidalee", "Nocturne", "Sejuani", "Skarner", "Trundle", "Vi", "Viego", "Wukong", "Xin Zhao"],
  Mid: ["Ahri", "Akali", "Annie", "Azir", "Cassiopeia", "Corki", "Galio", "Hwei", "LeBlanc", "Lissandra", "Orianna", "Sylas", "Syndra", "Taliyah", "Viktor", "Zoe"],
  Bot: ["Ashe", "Caitlyn", "Draven", "Ezreal", "Jinx", "Kai'Sa", "Kalista", "Lucian", "Miss Fortune", "Sivir", "Smolder", "Tristana", "Varus", "Xayah", "Zeri"],
  Support: ["Alistar", "Bard", "Blitzcrank", "Braum", "Karma", "Leona", "Lulu", "Milio", "Nami", "Nautilus", "Poppy", "Pyke", "Rakan", "Rell", "Renata Glasc", "Taric", "Thresh"],
};

export function champions(teams: Teams, role?: Role): string[] {
  const names = new Set<string>((role ? [role] : ROLES).flatMap((r) => RESERVE[r]));
  for (const team of [teams.us, teams.them]) {
    for (const r of role ? [role] : ROLES) for (const e of team.roster[r].pool) names.add(e.champion);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function setEntry(teams: Teams, team: TeamId, role: Role, entry: Entry | { champion: string; comfort: 0 }): Teams {
  const player = teams[team].roster[role];
  const rest = player.pool.filter((e) => e.champion !== entry.champion);
  const pool = entry.comfort === 0 ? rest : [...rest, entry as Entry].sort((a, b) => b.comfort - a.comfort || a.champion.localeCompare(b.champion));
  return { ...teams, [team]: { ...teams[team], roster: { ...teams[team].roster, [role]: { ...player, pool } } } };
}

const HEADER = "team,team_name,role,player,champion,comfort,games";
const quote = (text: string) => (/[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
export function toCsv(teams: Teams): string {
  const lines = [HEADER];
  for (const id of ["us", "them"] as const) for (const role of ROLES) {
    const player = teams[id].roster[role];
    for (const e of player.pool) lines.push([id, teams[id].name, role, player.name, e.champion, String(e.comfort), String(e.games)].map(quote).join(","));
  }
  return lines.join("\n") + "\n";
}
function cells(line: string): string[] {
  const out: string[] = []; let cell = ""; let inside = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i]!;
    if (inside) { if (c === '"') { if (line[i + 1] === '"') { cell += '"'; i += 1; } else inside = false; } else cell += c; }
    else if (c === '"') inside = true;
    else if (c === ",") { out.push(cell); cell = ""; }
    else cell += c;
  }
  return [...out, cell].map((s) => s.trim());
}
/** Read pools from CSV. Throws with the line number, so a bad file never half-loads. */
export function fromCsv(text: string): Teams {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines[0]?.trim() !== HEADER) throw new Error(`The first line must be: ${HEADER}`);
  const blank = (name: string): Team => ({ name, roster: Object.fromEntries(ROLES.map((r) => [r, { name: r, pool: [] }])) as unknown as Roster });
  const teams: Teams = { us: blank("Us"), them: blank("Them") };
  lines.slice(1).forEach((line, i) => {
    const at = `Line ${i + 2}`;
    const [id, teamName, role, player, champion, comfort, games] = cells(line);
    if (id !== "us" && id !== "them") throw new Error(`${at}: team must be "us" or "them".`);
    if (!ROLES.includes(role as Role)) throw new Error(`${at}: role must be one of ${ROLES.join(", ")}.`);
    if (!champion) throw new Error(`${at}: champion is missing.`);
    const c = Number(comfort); const g = Number(games || 0);
    if (!Number.isInteger(c) || c < 1 || c > 5) throw new Error(`${at}: comfort must be a whole number from 1 to 5.`);
    if (!Number.isInteger(g) || g < 0) throw new Error(`${at}: games must be 0 or more.`);
    const target = teams[id];
    if (teamName) target.name = teamName;
    const slot = target.roster[role as Role];
    if (player) slot.name = player;
    if (slot.pool.some((e) => e.champion === champion)) throw new Error(`${at}: ${champion} is listed twice for ${slot.name}.`);
    slot.pool.push({ champion, comfort: c, games: g });
  });
  for (const id of ["us", "them"] as const) for (const role of ROLES) {
    if (!teams[id].roster[role].pool.length) throw new Error(`${id} has no ${role} champions.`);
    teams[id].roster[role].pool.sort((a, b) => b.comfort - a.comfort);
  }
  return teams;
}
