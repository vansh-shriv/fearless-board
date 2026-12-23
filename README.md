# Fearless Board

A League of Legends draft planner for Fearless Draft, where a champion picked in one game
can't be picked again in the series. Each suggestion shows what a pick costs you, and the
other team, in the games still to come.

Entry for [Cloud9 x JetBrains: Sky's the Limit](https://cloud9.devpost.com/), category 2.

## Run it

```shell
npm install
npm run dev      # then open the address it prints
npm test
npm run build    # static files in dist/
```

## What it does

- Follows the 20-step tournament draft and blocks champions already picked in the series.
- Suggests the top three bans or picks, with reasons and the likely next move.
- Warns when a player has fewer strong picks left than games.
- Plans which champions to save for each later game, contested ones first.
- Edits champion pools by hand or from CSV, and prints a draft sheet.
- Saves in your browser. Nothing is uploaded.

## How a suggestion is scored

Comfort runs from 1 (emergency only) to 5 (signature).

1. **This game:** picks are matched to roles for the highest total comfort. An open role
   counts as 0.9 of the best champion still available.
2. **Later games:** each player's best remaining champions, one per game left. A champion
   the opponent also plays counts for up to half less, since it may not survive.
   Later games are weighted at 0.6.
3. **Look-ahead:** a three-step search assumes both teams choose well, looking at the 10
   strongest options first and 6 after that.

The weights are starting guesses. They have not been tested against real drafts, and the
score ignores patch strength, matchups and team composition.

## Does planning ahead help?

`npm run bench` has the advisor play itself on made-up teams, once planning for the whole
series and once looking only at the current game. Pools and sides are swapped, so neither can
explain the result. Over 30 matchups (120 series), the planner's final lineups had this many
more comfort points, out of 25 a game:

| Game 1 | Game 2 | Game 3 | Game 4 | Game 5 | Whole series |
| --- | --- | --- | --- | --- | --- |
| -0.88 | -0.85 | +0.68 | +3.09 | +2.42 | +4.46 (95% interval 3.58 to 5.34) |

It gives up a little early to be much stronger late. This measures the board's own comfort
scale on made-up pools, not real match wins, and a best-of-five can end in three games.

## Data

The included teams, players, ratings and game counts are made up. To use your own, save the
CSV under **Champion pools**, edit it and load it back:

```csv
team,team_name,role,player,champion,comfort,games
us,River Otters,Mid,Quill,Azir,5,16
```

GRID match data is licensed for the hackathon only. Don't commit it, or anything derived
from it, to this repository. `.gitignore` blocks the usual file types.

## Layout

- `src/rules.ts`: draft order, Fearless rules, undo
- `src/advisor.ts`: scoring and search, run in a web worker
- `src/pools.ts`: champion pools and CSV
- `src/App.tsx`, `src/PoolsView.tsx`: interface

Fearless Board isn't endorsed by Riot Games and doesn't reflect the views or opinions of
Riot Games or anyone officially involved in producing or managing Riot Games properties.
Riot Games and all associated properties are trademarks or registered trademarks of Riot
Games, Inc.

MIT licensed.
