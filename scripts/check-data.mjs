// Runs before `npm run build` and `npm run dev`: the game data and art are not in the repo
// (the art belongs to Hi-Rez), so they must be fetched from the wiki once with `npm run sync`.
import fs from 'node:fs';

const missing = ['src/data/gods.json', 'src/data/items.json', 'src/data/meta.json', 'public/wiki/gods'].filter((f) => !fs.existsSync(f));
if (missing.length) {
  console.error(`\n✗ Game data is missing (${missing.join(', ')}).\n  Run \`npm run sync\` first to download gods, items and art from the SMITE 2 wiki.\n`);
  process.exit(1);
}
