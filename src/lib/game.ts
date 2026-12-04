import godsJson from '../data/gods.json';
import itemsJson from '../data/items.json';
import metaJson from '../data/meta.json';

export type Stat = { key: string; label: string; value: string };
export type Slot = 'starter' | 'item' | 'relic' | 'curio';

export type God = {
  slug: string; name: string; title: string; pantheon: string; roles: string[];
  range: string; damage: string; released: string;
  icon: string | null; card: string | null; art: string | null;
  /** The god's Aspect (alternate kit), if the wiki lists one. Description is safe HTML. */
  aspect: { name: string; description: string; icon: string | null } | null;
};

export type Item = {
  slug: string; name: string; slot: Slot; tier: number | null; type: string;
  god: string | null; cost: number; totalCost: number; stats: Stat[];
  passive: string; active: string; tags: string[]; image: string | null;
};

export const gods = godsJson as God[];
export const items = itemsJson as Item[];
export const meta = metaJson as {
  syncedAt: string; source: string;
  emblems: { roles: Record<string, string>; pantheons: Record<string, string> };
};

export const godBySlug = new Map(gods.map((g) => [g.slug, g]));
export const itemBySlug = new Map(items.map((i) => [i.slug, i]));

export const ROLES = ['Solo', 'Jungle', 'Mid', 'Support', 'Carry'] as const;

/** A god's Aspect dressed up as an item, so icons and hover cards can show it like any other slot. */
export const aspectItem = (g: God): Item | null =>
  g.aspect
    ? {
        slug: `aspect-${g.slug}`, name: g.aspect.name, slot: 'aspect' as Slot, tier: null, type: 'God Aspect',
        god: g.slug, cost: 0, totalCost: 0, stats: [], passive: g.aspect.description, active: '', tags: [], image: g.aspect.icon,
      }
    : null;

/** Items a given god may use (hides other gods' signature items). */
export const itemsForGod = (slug: string) => items.filter((i) => !i.god || i.god === slug);

/** Hero image for a god, falling back to its portrait card. */
export const heroArt = (g: God) => g.art ?? g.card ?? g.icon ?? '';
