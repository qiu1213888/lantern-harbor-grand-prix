// Lantern Harbor Grand Prix — entry program.
// Copies the static game and its screenshots into the output directory and
// writes dossier.json with the vendored makefun-game builder.
// Deterministic: no clock, no randomness, no network, standard library only.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Validate the hand-in before writing anything: 3 or 4 real screenshots,
// each within the 256 KiB cap, and a playable game/index.html.
const shotsDir = join(root, 'screenshots');
const shots = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter((name) => /\.(jpe?g|png)$/i.test(name)).sort()
  : [];
if (shots.length < 3 || shots.length > 4) {
  console.error(`Lantern Harbor Grand Prix: expected 3 or 4 screenshots, found ${shots.length}`);
  process.exit(1);
}
for (const name of shots) {
  const bytes = statSync(join(shotsDir, name)).size;
  if (bytes > 262144) {
    console.error(`Lantern Harbor Grand Prix: screenshot ${name} is ${bytes} bytes, over the 256 KiB cap`);
    process.exit(1);
  }
}
if (!existsSync(join(root, 'game', 'index.html'))) {
  console.error('Lantern Harbor Grand Prix: game/index.html is missing');
  process.exit(1);
}

// Only ever create and fill the output directory — never delete it, so a
// rerun over a previous output stays safe in any sandbox.
mkdirSync(out, { recursive: true });
cpSync(join(root, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Lantern Harbor Grand Prix: dossier written (${dossier.length} bytes, ${shots.length} screenshots)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`Lantern Harbor Grand Prix: dossier refused: ${err.message}`);
  process.exitCode = 1;
}
