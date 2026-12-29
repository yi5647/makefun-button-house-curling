# makefun-button-house-curling

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/yi5647/makefun-button-house-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/yi5647/makefun-button-house-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

**Button House Curling** — a complete top-down curling
match in one canvas. You throw the red stones against a
yellow CPU over four ends, eight stones a side per end.

- Aim with the mouse or arrow keys; the dotted guide shows
  the predicted line including curl.
- Hold Space (or the mouse) to charge power, release to
  deliver. A marker shows draw weight to the button.
- Q / E choose which way the stone curls; the bend grows
  as the stone slows, like real ice.
- Hold S or the mouse while your stone slides to sweep:
  friction drops, the line straightens, and a brush trail
  is left on the ice.
- Elastic stone-on-stone collisions for takeouts and
  raises, hog-line removal for short stones, guards,
  hammer passing to the team that did not score, blank
  ends, and real house scoring (only the closest team's
  stones inside the opponent's best count).
- The CPU reads the house: it draws, guards its shot, or
  goes for the takeout when you are sitting shot.
- End and match scorecards, stones-remaining pips, hammer
  marker, provisional "sitting" count, and WebAudio clicks.

No libraries and no network requests: `game/index.html`
plus `game/src/main.js`, playable offline in a desktop
browser.

Bounty: https://make.fun/bounty/best-curling-game-20261228-2125

## Run it

```sh
node serve.ts        # then open http://localhost:8080
node main.ts         # hand-in: copies game/ + screenshots/, writes dossier
```
