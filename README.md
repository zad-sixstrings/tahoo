# Tahoo — Smite 2 builds, Tahuti-approved

Named after the Rod of Tahuti, the item that belongs in every build (citation needed). Tahoo is a small web app for saving favourite **SMITE 2** builds at home. Pick a god, click **New build**, drop items into the squares, save. Everyone on the home network sees the same builds. There are no accounts.

- **Astro 7** (server mode, Node adapter) + **Svelte 5** for the interactive parts
- **JSON files only**: each build is one file in `data/builds/`
- God and item data plus artwork come from [wiki.smite2.com](https://wiki.smite2.com). They are downloaded once and served locally, so the app works even if the wiki is down.

## Using it

| Where | What |
| --- | --- |
| Home | Search and filter gods (press <kbd>/</kbd> to search). Gold badges show how many builds a god has. |
| God page | Saved builds for that god, with **Edit**, **Duplicate** and **Delete**. Hover any item for its stats and passive. |
| Builder | Tap a square, then tap an item. You can also drag items in, and drag between squares to reorder. Each build has a Starter, 6 items, a Relic, a Curio and an optional God Aspect toggle (for gods that have one). Gold and stat totals update as you go. <kbd>Ctrl</kbd>+<kbd>S</kbd> saves. |
| All builds | Every build for every god, filterable by who made it. |

The **Made by** name is remembered per device, so each of you only types it once.

## Developing (on your PC)

```powershell
git clone https://github.com/zad-sixstrings/tahoo.git
cd tahoo
npm install
npm run sync       # first time only: downloads gods, items and art from the wiki
npm run dev        # http://localhost:4321 (also reachable from your LAN)
```

### Game data comes from the wiki, not the repo

The god and item data (`src/data/*.json`) and the artwork (`public/wiki/`) are **not committed**. The art is © Hi-Rez Studios, so this public repo doesn't redistribute it. Every machine fetches its own copy:

```powershell
npm run sync            # downloads only images that are missing
npm run sync -- --force # re-downloads every image
```

Run it again whenever a SMITE 2 patch adds gods, items or aspects. Saved builds are not touched. If the wiki removes an item that a build uses, that square shows as empty. `npm run dev` and `npm run build` refuse to start without the data and tell you to run the sync.

## Running it on the Raspberry Pi

You need a **64-bit Raspberry Pi OS**, **git** and **Node.js 22 or newer**.

1. **Install Node 22** (once):
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt-get install -y nodejs git
   node -v
   ```

2. **Clone, sync and build**:
   ```bash
   mkdir -p ~/apps && cd ~/apps
   git clone https://github.com/zad-sixstrings/tahoo.git
   cd tahoo
   npm install --no-audit --no-fund
   npm run sync
   npm run build
   mkdir -p ~/apps/tahoo-data/builds
   ```

3. **Run it as a service**, so it starts on boot and restarts if it crashes:
   ```bash
   sudo cp deploy/tahoo.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now tahoo
   systemctl status tahoo
   ```
   The service runs as user `zad` from `~/apps/tahoo`. If yours differ, edit `User=` and the paths in the service file first.

4. **Open it** from any device at home: `http://<pi-hostname>.local:4321`, or `http://<pi-ip>:4321`.

### Updating the app

```bash
cd ~/apps/tahoo && git pull && npm install --no-audit --no-fund && npm run sync && npm run build && sudo systemctl restart tahoo
```

`npm run sync` is only needed when a patch added gods or items, but running it every time doesn't hurt: it only downloads what's missing.

### Backing up builds

All builds are plain JSON files in `~/apps/tahoo-data/builds`, outside the git checkout, so `git pull` never touches them. To back them up, copy that folder somewhere. To restore, copy the files back.

## Configuration

| Env var | Default | Meaning |
| --- | --- | --- |
| `PORT` | `4321` | Port to listen on |
| `HOST` | all interfaces | Address to bind |
| `BUILDS_DIR` | `./data/builds` | Where build JSON files are stored |

## Project layout

```
scripts/sync-wiki.mjs        wiki → src/data/*.json + public/wiki/** (webp)
src/lib/game.ts              gods/items types and lookups
src/lib/builds.ts            JSON-file storage (atomic writes) + validation
src/pages/api/builds/…       REST API: GET/POST /api/builds, GET/PUT/DELETE /api/builds/:id
src/pages/…                  home, god page, new/edit builder, all builds
src/components/…             Svelte islands (GodGrid, Builder, BuildList, tooltip)
```

Game data and artwork © Hi-Rez Studios, via the community SMITE 2 Wiki. This is a private, non-commercial family project. Tahuti remains mandatory.
