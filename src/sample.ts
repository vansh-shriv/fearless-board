// Made-up teams, players, comfort ratings and game counts, so the board works without
// match data. None of this describes a real player or team.
import type { Player, Teams } from "./pools";

const player = (name: string, text: string): Player => ({
  name,
  pool: text.split(";").map((item) => {
    const [champion, comfort, games] = item.split(":").map((s) => s.trim());
    return { champion: champion!, comfort: Number(comfort), games: Number(games) };
  }).sort((a, b) => b.comfort - a.comfort),
});

export const SAMPLE: Teams = {
  us: { name: "River Otters", roster: {
    Top: player("Pebble", "Gnar:5:14;Ornn:5:11;K'Sante:4:12;Renekton:4:9;Jax:3:5;Rumble:3:4;Sion:3:6;Aatrox:2:3"),
    Jungle: player("Thicket", "Sejuani:5:13;Maokai:4:9;Vi:4:11;Xin Zhao:4:8;Jarvan IV:3:6;Lillia:3:4;Nidalee:2:2"),
    Mid: player("Quill", "Azir:5:16;Orianna:5:12;Taliyah:4:7;Ahri:4:9;Syndra:3:5;Corki:3:4;Galio:2:3"),
    Bot: player("Marlow", "Jinx:5:13;Kai'Sa:4:12;Ezreal:4:8;Varus:4:7;Xayah:3:5;Ashe:3:4;Zeri:2:3"),
    Support: player("Fern", "Nautilus:5:12;Rell:4:9;Alistar:4:8;Leona:4:7;Braum:3:5;Renata Glasc:3:4;Karma:2:2"),
  } },
  them: { name: "Copper Foxes", roster: {
    Top: player("Anvil", "K'Sante:5:15;Rumble:5:10;Aatrox:4:11;Jax:4:8;Ambessa:4:6;Gnar:3:5;Renekton:3:4;Camille:2:2"),
    Jungle: player("Drift", "Vi:5:14;Nidalee:4:8;Lillia:4:9;Sejuani:4:7;Viego:4:8;Xin Zhao:3:5;Wukong:3:4"),
    Mid: player("Sable", "Ahri:5:12;Syndra:5:11;Azir:4:9;LeBlanc:4:8;Sylas:3:5;Akali:3:6;Orianna:3:4;Hwei:2:3"),
    Bot: player("Cinder", "Kai'Sa:5:14;Varus:5:10;Lucian:4:8;Draven:4:7;Jinx:3:5;Kalista:3:6;Ezreal:3:4"),
    Support: player("Moss", "Rakan:5:11;Thresh:4:10;Rell:4:8;Nautilus:4:6;Nami:3:5;Lulu:3:4;Pyke:2:3"),
  } },
};
