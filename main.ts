// Button House Curling hand-in (Node 22+, standard library
// only). The game is the static site under game/ — one canvas,
// no libraries, no network requests — played with mouse and
// keyboard. This program copies game/ and screenshots/ to
// /output and writes the dossier.json the judge reads, using
// the vendored make.fun library in vendor/.
//
// Run it locally:  node serve.ts   then open the printed URL.
// Outside the grader:  MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

console.log('Button House Curling: handing in game/ and screenshots/');
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: four screenshots of at most 256 KiB, the
// game tree within its file/byte/path limits, dossier text
// capped at 160 KiB.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('wrote dossier.json');
} catch (err) {
  console.error(`main.ts: no dossier.json written: ${(err as Error).message}`);
  process.exitCode = 1;
}
