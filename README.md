# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Ezreal23/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Ezreal23/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A make.fun entry for [Build the best token launch radar](https://make.fun/bounty/token-radar-01): a Node 22 program (standard library only) that reads the sealed DefiLlama snapshot, ranks 178 pre-token protocols by an implied value, and renders a sortable, filterable dashboard with a per-protocol detail view, a farm plan for each protocol, and a model sandbox.

## How it works

The model (radar-2) prices each pre-token protocol from the snapshot's own figures, never from a list of names:

```
implied = TVL × comparable × growth × maturity × breadth
comparable = median mcap/TVL of live tokens in the category
             (5+ peers, else the global median), clamped 0.05–1.50
growth     = 1 + clamp(7d change, −60%, +120%) × 0.5
maturity   = 0.6 + min(age, 1095d) / 1095 × 0.4   (unknown age: 365d)
breadth    = 1 + 0.02 × min(chains − 1, 5)
```

The board covers all 40 watchlist protocols plus the 138 early finds below the $50M floor that pass the watchlist's own product test (pre-token, not a wrapped, staked or bridged product, not a versioned pool, not an exchange). Live-token protocols are kept apart as the market's own values — and as the comparables the model is priced from. Each protocol gets a seven-step farm plan derived from its category, chains, TVL and age, with what each step costs and how long it takes.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

The program writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` to the output directory. Run it twice and the outputs are byte-identical.

## The dashboard

Open `dashboard/index.html` beside `data.js`: the ranked board (sortable, searchable, filterable by category, chain and watchlist), a detail view for each protocol with its value breakdown and farm plan, the live-token view, and the model view with the category comparables table and a sandbox that re-ranks the board from the same figures under different weights.

## License

MIT. See [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?ref=1v9fq7x1&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
