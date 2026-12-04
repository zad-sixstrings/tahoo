/**
 * Builds are stored as one JSON file each in BUILDS_DIR (default ./data/builds).
 * Writes go to a temp file first and are renamed into place, so a crash or
 * power cut on the Pi never leaves a half-written build behind.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { godBySlug, itemBySlug, type Slot } from './game';

export type Build = {
  id: string;
  god: string;
  name: string;
  author: string;
  role: string;
  notes: string;
  starter: string | null;
  items: (string | null)[]; // always 6 entries
  relic: string | null;
  curio: string | null;
  /** Playing the god's Aspect. Missing on builds saved before aspects existed (= false). */
  aspect?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type BuildInput = Omit<Build, 'id' | 'createdAt' | 'updatedAt'>;

const DIR = path.resolve(process.env.BUILDS_DIR ?? path.join(process.cwd(), 'data', 'builds'));
const ID_RE = /^[a-z0-9]{6,32}$/;

export class ValidationError extends Error {}

async function ensureDir() {
  await fs.mkdir(DIR, { recursive: true });
}

const fileFor = (id: string) => {
  if (!ID_RE.test(id)) throw new ValidationError('Invalid build id');
  return path.join(DIR, `${id}.json`);
};

async function writeAtomic(file: string, data: unknown) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

export async function listBuilds(filter: { god?: string } = {}): Promise<Build[]> {
  await ensureDir();
  const files = (await fs.readdir(DIR)).filter((f) => f.endsWith('.json'));
  const builds: Build[] = [];
  for (const f of files) {
    try {
      const b = JSON.parse(await fs.readFile(path.join(DIR, f), 'utf8')) as Build;
      if (!filter.god || b.god === filter.god) builds.push(b);
    } catch {
      // Skip unreadable files rather than breaking the whole list.
    }
  }
  return builds.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getBuild(id: string): Promise<Build | null> {
  try {
    return JSON.parse(await fs.readFile(fileFor(id), 'utf8')) as Build;
  } catch (e) {
    if (e instanceof ValidationError) throw e;
    return null;
  }
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function itemOrNull(v: unknown, slot: Slot, god: string): string | null {
  if (v == null || v === '') return null;
  const item = typeof v === 'string' ? itemBySlug.get(v) : undefined;
  if (!item) throw new ValidationError(`Unknown item: ${String(v)}`);
  if (item.slot !== slot) throw new ValidationError(`${item.name} can't go in a ${slot} slot`);
  if (item.god && item.god !== god) throw new ValidationError(`${item.name} belongs to another god`);
  return item.slug;
}

export function validate(body: any): BuildInput {
  if (!body || typeof body !== 'object') throw new ValidationError('Missing build data');
  const god = str(body.god, 64);
  if (!godBySlug.has(god)) throw new ValidationError('Pick a god first. Any god. Please.');
  const name = str(body.name, 60);
  if (!name) throw new ValidationError('Your build needs a name');
  const raw = Array.isArray(body.items) ? body.items.slice(0, 6) : [];
  while (raw.length < 6) raw.push(null);
  const items = raw.map((v: unknown) => itemOrNull(v, 'item', god));
  const filled = items.filter(Boolean);
  if (new Set(filled).size !== filled.length) throw new ValidationError('Same item twice? Nice try. Each item only once');
  const input: BuildInput = {
    god,
    name,
    author: str(body.author, 30),
    role: str(body.role, 20),
    notes: str(body.notes, 2000),
    starter: itemOrNull(body.starter, 'starter', god),
    items,
    relic: itemOrNull(body.relic, 'relic', god),
    curio: itemOrNull(body.curio, 'curio', god),
    aspect: body.aspect === true && !!godBySlug.get(god)?.aspect,
  };
  if (!input.starter && !filled.length && !input.relic && !input.curio) {
    throw new ValidationError('An empty build? Bold strategy. Add at least one item');
  }
  return input;
}

export async function createBuild(input: BuildInput): Promise<Build> {
  await ensureDir();
  const now = new Date().toISOString();
  const id = Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
  const build: Build = { id, ...input, createdAt: now, updatedAt: now };
  await writeAtomic(fileFor(id), build);
  return build;
}

export async function updateBuild(id: string, input: BuildInput): Promise<Build | null> {
  const existing = await getBuild(id);
  if (!existing) return null;
  const build: Build = { ...existing, ...input, id, updatedAt: new Date().toISOString() };
  await writeAtomic(fileFor(id), build);
  return build;
}

export async function deleteBuild(id: string): Promise<boolean> {
  try {
    await fs.unlink(fileFor(id));
    return true;
  } catch (e) {
    if (e instanceof ValidationError) throw e;
    return false;
  }
}

/** Number of builds saved per god slug. */
export async function buildCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const b of await listBuilds()) counts[b.god] = (counts[b.god] ?? 0) + 1;
  return counts;
}
