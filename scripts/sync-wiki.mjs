#!/usr/bin/env node
/**
 * Pulls gods + items from wiki.smite2.com (MediaWiki + Bucket API) and writes:
 *   src/data/gods.json, src/data/items.json, src/data/meta.json
 *   public/wiki/gods/*.webp, public/wiki/items/*.webp
 *
 * Usage:  npm run sync            (only downloads images that are missing)
 *         npm run sync -- --force (re-downloads every image)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://wiki.smite2.com/api.php';
// The wiki challenges browser-looking user agents; a descriptive one is welcome.
const UA = 'Smite2BuildsSaver/1.0 (personal hobby project; local network app)';
const FORCE = process.argv.includes('--force');

const DATA_DIR = path.join(ROOT, 'src', 'data');
const IMG_DIR = path.join(ROOT, 'public', 'wiki');

const STAT_LABELS = {
  HP: 'Max Health', Int: 'Intelligence', Str: 'Strength', PProt: 'Physical Protection',
  MProt: 'Magical Protection', MPR: 'Mana Regen', CDR: 'Cooldown Rate', AS: 'Attack Speed',
  MP: 'Max Mana', LS: 'Lifesteal', Pen: 'Penetration', HPR: 'Health Regen',
  BAP: 'Basic Attack Power', Crit: 'Critical Chance', Plat: 'Plating', Ten: 'Tenacity',
  Damp: 'Dampening', Echo: 'Echo', Path: 'Pathfinding', MS: 'Movement Speed',
};

// ---------------------------------------------------------------- helpers
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slugify = (s) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function api(params, tries = 4) {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i >= tries) throw err;
      await sleep(800 * (i + 1));
    }
  }
}

const bucket = async (query) => {
  const d = await api({ action: 'bucket', query });
  if (d.error) throw new Error(`Bucket error: ${JSON.stringify(d.error)}`);
  return d.bucket;
};

const progress = (n, total) => {
  if (process.stdout.isTTY) process.stdout.write(`\r  images ${n}/${total}`);
  else if (n === total) process.stdout.write(`  images ${n}/${total}`);
};

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

async function pool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

/** Fetch wikitext + categories for many pages. */
async function fetchPages(titles) {
  const out = new Map();
  for (const group of chunk(titles, 50)) {
    const d = await api({
      action: 'query', prop: 'revisions|categories', rvprop: 'content', rvslots: 'main',
      cllimit: 'max', titles: group.join('|'),
    });
    for (const p of d.query.pages) {
      out.set(p.title, {
        text: p.revisions?.[0]?.slots?.main?.content ?? '',
        cats: (p.categories ?? []).map((c) => c.title.replace(/^Category:/, '')),
      });
    }
  }
  return out;
}

/** Resolve File: titles to download URLs (optionally a resized thumb). */
async function resolveFiles(fileNames, width) {
  const out = new Map();
  const titles = [...new Set(fileNames.filter(Boolean))].map((f) => `File:${f}`);
  for (const group of chunk(titles, 50)) {
    const params = { action: 'query', prop: 'imageinfo', iiprop: 'url', titles: group.join('|') };
    if (width) params.iiurlwidth = String(width);
    const d = await api(params);
    const norm = new Map((d.query.normalized ?? []).map((n) => [n.to, n.from]));
    for (const p of d.query.pages) {
      const info = p.imageinfo?.[0];
      if (!info) continue;
      const original = (norm.get(p.title) ?? p.title).replace(/^File:/, '');
      out.set(original, info.thumburl ?? info.url);
      out.set(p.title.replace(/^File:/, ''), info.thumburl ?? info.url);
    }
  }
  return out;
}

async function download(url, dest, { width, height, quality = 82 }) {
  if (!FORCE) {
    try { await fs.access(dest); return true; } catch {}
  }
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) { console.warn(`  ! ${res.status} ${url}`); return false; }
  const buf = Buffer.from(await res.arrayBuffer());
  await sharp(buf).resize({ width, height, fit: 'inside', withoutEnlargement: true })
    .webp({ quality }).toFile(dest);
  return true;
}

// ---------------------------------------------------------------- wikitext parsing
/** Return the body of the first {{Name ...}} template, brace-balanced. */
function extractTemplate(text, name) {
  const re = new RegExp(`\\{\\{\\s*${name}\\s*[|\\n}]`, 'i');
  const m = re.exec(text);
  if (!m) return null;
  let depth = 0;
  for (let i = m.index; i < text.length - 1; i++) {
    if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; }
    else if (text[i] === '}' && text[i + 1] === '}') {
      depth--; i++;
      if (depth === 0) return text.slice(m.index + 2, i - 1);
    }
  }
  return null;
}

/** Split template params on top-level pipes → { key: value }. */
function parseParams(body) {
  const parts = [];
  let depth = 0, cur = '';
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if (two === '}}' || two === ']]') { depth--; cur += two; i++; continue; }
    if (body[i] === '|' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += body[i];
  }
  parts.push(cur);
  const params = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq === -1) continue;
    params[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim();
  }
  return params;
}

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Simplify a wikitext fragment to plain text (links/templates/tags flattened). */
function flatten(s) {
  let t = s;
  t = t.replace(/<ref[^>]*>[\s\S]*?<\/ref>|<ref[^>]*\/>/gi, '');
  t = t.replace(/<!--[\s\S]*?-->/g, '');
  t = t.replace(/<math[^>]*>([\s\S]*?)<\/math>/gi, '$1');
  t = t.replace(/<br\s*\/?>/gi, '\n');
  t = t.replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '');
  // Templates, innermost first: {{ItemLink|Name=X}} → X, {{Int|30}} → +30 Intelligence, {{X|y}} → y
  for (let guard = 0; guard < 10 && /\{\{/.test(t); guard++) {
    t = t.replace(/\{\{([^{}]*)\}\}/g, (_, inner) => {
      const [name, ...args] = inner.split('|').map((x) => x.trim());
      if (STAT_LABELS[name]) return `+${args[0] ?? ''} ${STAT_LABELS[name]}`;
      const named = args.find((a) => /^name\s*=/i.test(a));
      if (named) return named.replace(/^name\s*=\s*/i, '');
      const positional = args.filter((a) => !a.includes('='));
      return positional.length ? positional[positional.length - 1] : '';
    });
  }
  t = t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  t = t.replace(/\[https?:\/\/\S+\s([^\]]+)\]/g, '$1');
  t = t.replace(/<[^>]+>/g, '');
  t = t.replace(/&nbsp;/g, ' ');
  return t;
}

/** Wikitext → tiny safe HTML (only <strong>, <em>, <br>, <ul>/<li>, <p>). */
function toHtml(s) {
  if (!s) return '';
  const lines = flatten(s).split('\n').map((l) => l.trim());
  const html = [];
  let inList = false;
  const fmt = (l) => escapeHtml(l)
    .replace(/'''(.+?)'''/g, '<strong>$1</strong>')
    .replace(/''(.+?)''/g, '<em>$1</em>');
  for (const line of lines) {
    if (/^\*+/.test(line)) {
      if (!inList) { html.push('<ul>'); inList = true; }
      html.push(`<li>${fmt(line.replace(/^\*+\s*/, ''))}</li>`);
      continue;
    }
    if (inList) { html.push('</ul>'); inList = false; }
    if (line) html.push(`<p>${fmt(line)}</p>`);
  }
  if (inList) html.push('</ul>');
  return html.join('').replace(/<\/p><p>/g, '<br>');
}

function parseStats(params) {
  const stats = [];
  for (let i = 1; i <= 12; i++) {
    const raw = params[`stat${i}`];
    if (!raw) continue;
    const re = /\{\{\s*([A-Za-z]+)\s*\|\s*([^}|]+)\}\}/g;
    let m, found = false;
    while ((m = re.exec(raw))) {
      if (!STAT_LABELS[m[1]]) continue;
      found = true;
      stats.push({ key: m[1], label: STAT_LABELS[m[1]], value: m[2].trim() });
    }
    if (!found) {
      const text = flatten(raw).replace(/'''/g, '').trim();
      if (text) stats.push({ key: 'Text', label: text, value: '' });
    }
  }
  return stats;
}

const linkText = (s = '') => [...s.matchAll(/\[\[(?!File:)(?:[^\]|]*\|)?([^\]]+)\]\]/g)].map((m) => m[1].trim());
const fileName = (s = '') => (s.match(/\[\[File:([^|\]]+)/) ?? [])[1]?.trim();

// ---------------------------------------------------------------- gods
async function syncGods() {
  console.log('» Gods');
  const rows = await bucket("bucket('god_infoboxs2').select('icon','name','pantheon','attack','role','cost','date').limit(500).run()");

  // Titles ("Goddess of Night") live in Data:Gods.json
  const titles = new Map();
  try {
    const d = await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: 'Data:Gods.json' });
    const json = JSON.parse(d.query.pages[0].revisions[0].slots.main.content);
    for (const g of json.json ?? json) if (g.name) titles.set(g.name.toLowerCase(), g.title);
  } catch (e) { console.warn('  ! could not read Data:Gods.json', e.message); }

  const gods = rows.map((r) => {
    const name = linkText(r.name)[0] ?? r.name;
    const attack = linkText(r.attack);
    const icon = fileName(r.icon);
    return {
      slug: slugify(name),
      name,
      title: titles.get(name.toLowerCase()) ?? '',
      pantheon: linkText(r.pantheon)[0] ?? '',
      roles: linkText(r.role),
      range: attack.find((a) => /melee|ranged/i.test(a)) ?? '',
      damage: attack.find((a) => /magical|physical/i.test(a)) ?? '',
      released: r.date ?? '',
      _pantheonIcon: fileName(r.pantheon),
      _roleIcons: [...(r.role ?? '').matchAll(/\[\[File:([^|\]]+)/g)].map((m) => m[1].trim()),
      _icon: icon,
      _card: icon?.replace(/ Icon\.png$/i, '.png'),
      _art: icon?.replace(/ Icon\.png$/i, ' - Full Art.png'),
    };
  }).filter((g) => g.name && g._icon)
    .sort((a, b) => a.name.localeCompare(b.name));

  const dir = path.join(IMG_DIR, 'gods');
  await fs.mkdir(dir, { recursive: true });
  const icons = await resolveFiles(gods.map((g) => g._icon));
  const cards = await resolveFiles(gods.map((g) => g._card));
  const arts = await resolveFiles(gods.flatMap((g) => [g._art, g._art?.replace(/\.png$/, '.jpg')]), 1600);
  // Some gods only have full art for a skin, or as .jpg: search their files.
  for (const g of gods) {
    if (arts.has(g._art)) continue;
    const jpg = g._art?.replace(/\.png$/, '.jpg');
    if (arts.has(jpg)) { g._art = jpg; continue; }
    const prefix = g._icon.replace(/ Default Icon\.png$/i, '').replace(/ /g, '_');
    const d = await api({ action: 'query', list: 'allimages', aiprefix: prefix, ailimit: '200' });
    const full = d.query.allimages.map((i) => i.name).find((n) => /Full_Art\.(png|jpe?g)$/i.test(n));
    if (full) {
      const extra = await resolveFiles([full], 1600);
      const url = extra.get(full) ?? extra.get(full.replace(/_/g, ' '));
      if (url) { g._art = full; arts.set(full, url); }
    }
  }

  let n = 0;
  await pool(gods, 6, async (g) => {
    const jobs = [
      ['icon', icons.get(g._icon), { width: 256 }],
      ['card', cards.get(g._card), { width: 400 }],
      ['art', arts.get(g._art), { width: 1600, quality: 78 }],
    ];
    for (const [kind, url, opts] of jobs) {
      if (!url) { g[kind] = null; continue; }
      const file = `${g.slug}-${kind}.webp`;
      const ok = await download(url, path.join(dir, file), opts);
      g[kind] = ok ? `/wiki/gods/${file}` : null;
    }
    delete g._icon; delete g._card; delete g._art;
    progress(++n, gods.length);
  });
  console.log();

  // Small role + pantheon emblems, keyed by name.
  const icons2 = { roles: {}, pantheons: {} };
  const want = new Map();
  for (const g of gods) {
    if (g._pantheonIcon) want.set(g._pantheonIcon, ['pantheons', g.pantheon]);
    g._roleIcons.forEach((f, i) => g.roles[i] && want.set(f, ['roles', g.roles[i]]));
    delete g._pantheonIcon; delete g._roleIcons;
  }
  const emblemDir = path.join(IMG_DIR, 'emblems');
  await fs.mkdir(emblemDir, { recursive: true });
  const emblemUrls = await resolveFiles([...want.keys()]);
  for (const [f, [kind, name]] of want) {
    const url = emblemUrls.get(f);
    if (!url) continue;
    const file = `${kind}-${slugify(name)}.webp`;
    if (await download(url, path.join(emblemDir, file), { width: 64, quality: 90 })) icons2[kind][name] = `/wiki/emblems/${file}`;
  }
  gods.emblems = icons2;

  await syncAspects(gods);
  return gods;
}

/** Each god page has a "God Aspect" section: {{Achievement|name=…|image=…|description=…}}. */
async function syncAspects(gods) {
  console.log('» Aspects');
  const pages = await fetchPages(gods.map((g) => g.name));
  const found = [];
  for (const g of gods) {
    g.aspect = null;
    const text = pages.get(g.name)?.text ?? '';
    const at = text.search(/==\s*God Aspects?\s*==/i);
    if (at === -1) continue;
    const body = extractTemplate(text.slice(at), 'Achievement');
    if (!body) continue;
    const params = parseParams(body);
    if (!params.name) continue;
    g.aspect = {
      name: flatten(params.name).trim(),
      description: toHtml(params.description ?? ''),
      icon: null,
      _image: (params.image ?? '').replace(/^(File|Image):/i, '').trim(),
    };
    found.push(g);
  }
  const dir = path.join(IMG_DIR, 'aspects');
  await fs.mkdir(dir, { recursive: true });
  const urls = await resolveFiles(found.map((g) => g.aspect._image));
  await pool(found, 6, async (g) => {
    const url = urls.get(g.aspect._image);
    const file = `${g.slug}.webp`;
    if (url && (await download(url, path.join(dir, file), { width: 128, quality: 88 }))) g.aspect.icon = `/wiki/aspects/${file}`;
    delete g.aspect._image;
  });
  console.log(`  ${found.length}/${gods.length} gods have an aspect`);
}

// ---------------------------------------------------------------- items
function classify(cats, params) {
  const type = params.type ?? '';
  if (cats.includes('Removed items')) return null;
  if (cats.includes('Consumable items') || /consumable/i.test(type)) return null;
  if (cats.includes('Curios') || /curio/i.test(type)) return 'curio';
  if (cats.includes('Relics') || /relic/i.test(type)) return 'relic';
  if (cats.includes('Starter items') || /starter/i.test(type)) return 'starter';
  return 'item';
}

async function syncItems(gods) {
  console.log('» Items');
  const rows = await bucket("bucket('item_infobox').select('page_name','icon','cost','total_cost').limit(2000).run()");
  const pages = await fetchPages(rows.map((r) => r.page_name));
  const godNames = gods.map((g) => g.name).sort((a, b) => b.length - a.length);

  const items = [];
  for (const r of rows) {
    const page = pages.get(r.page_name);
    if (!page) continue;
    const body = extractTemplate(page.text, 'Item infobox');
    if (!body) continue;
    const params = parseParams(body);
    const slot = classify(page.cats, params);
    if (!slot) continue;

    const godSpecific = page.cats.includes('God Specific items') || /god specific/i.test(params.type ?? '');
    let god = null;
    if (godSpecific) {
      // Credit the item to the god whose name the article mentions first.
      const prose = page.text.replace(body, '');
      let best = Infinity;
      for (const n of godNames) {
        const i = prose.search(new RegExp(`\\[\\[${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\]\\]|\\|)`));
        if (i !== -1 && i < best) { best = i; god = n; }
      }
    }

    const tierNum = parseInt(params.tier, 10);
    items.push({
      slug: slugify(r.page_name),
      name: r.page_name,
      slot,
      tier: Number.isFinite(tierNum) ? tierNum : null,
      type: godSpecific ? 'God Specific' : (params.type || (slot === 'item' ? '' : slot[0].toUpperCase() + slot.slice(1))),
      god: god ? slugify(god) : null,
      cost: r.cost ?? (parseInt(params.cost, 10) || 0),
      totalCost: r.total_cost ?? (parseInt(params.totalcost, 10) || r.cost || 0),
      stats: parseStats(params),
      passive: toHtml(params.passive),
      active: toHtml(params.active),
      tags: page.cats.filter((c) => / items$/.test(c) && !/^(Tier \d|Passive|Active|Starter|Offensive|Defensive|Hybrid|God Specific) items$/.test(c)
        && !/broken|Pages/.test(c)).map((c) => c.replace(/ items$/, '')),
      _file: (params.image || r.icon || '').replace(/^\[\[|\]\]$/g, '').replace(/^File:/i, '').trim(),
    });
  }

  const dir = path.join(IMG_DIR, 'items');
  await fs.mkdir(dir, { recursive: true });
  const urls = await resolveFiles(items.map((i) => i._file));
  let n = 0;
  await pool(items, 8, async (it) => {
    const url = urls.get(it._file) ?? urls.get(it._file.replace(/_/g, ' '));
    const file = `${it.slug}.webp`;
    it.image = url && (await download(url, path.join(dir, file), { width: 128, quality: 85 })) ? `/wiki/items/${file}` : null;
    if (!it.image) console.warn(`\n  ! no image for ${it.name} (${it._file})`);
    delete it._file;
    progress(++n, items.length);
  });
  console.log();

  const order = { starter: 0, item: 1, relic: 2, curio: 3 };
  return items.sort((a, b) => order[a.slot] - order[b.slot] || (b.tier ?? 0) - (a.tier ?? 0) || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- main
const gods = await syncGods();
const items = await syncItems(gods);
await fs.mkdir(DATA_DIR, { recursive: true });
await fs.writeFile(path.join(DATA_DIR, 'gods.json'), JSON.stringify(gods, null, 1));
await fs.writeFile(path.join(DATA_DIR, 'items.json'), JSON.stringify(items, null, 1));
await fs.writeFile(path.join(DATA_DIR, 'meta.json'), JSON.stringify({
  syncedAt: new Date().toISOString(), source: 'https://wiki.smite2.com',
  gods: gods.length, items: items.length, emblems: gods.emblems,
}, null, 1));

const bySlot = items.reduce((a, i) => ((a[i.slot] = (a[i.slot] ?? 0) + 1), a), {});
console.log(`✓ ${gods.length} gods, ${items.length} items`, bySlot);
