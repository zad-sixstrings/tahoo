import type { Item } from '../lib/game';

/** One shared hover-card state per page. */
export const tip = $state<{ item: Item | null; x: number; y: number }>({ item: null, x: 0, y: 0 });

export function showTip(item: Item | null, e: PointerEvent | FocusEvent) {
  if (!item) return hideTip();
  tip.item = item;
  if ('clientX' in e && e.pointerType !== 'touch') {
    tip.x = e.clientX;
    tip.y = e.clientY;
  } else {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    tip.x = r.right;
    tip.y = r.top;
  }
}

export function hideTip() {
  tip.item = null;
}

const TYPE_COLORS: Record<string, string> = {
  Offensive: 'var(--offense)',
  Defensive: 'var(--defense)',
  Hybrid: 'var(--hybrid)',
  Starter: 'var(--starter)',
  Relic: 'var(--relic)',
  Curio: 'var(--curio)',
  'God Specific': 'var(--gold)',
  'God Aspect': 'var(--aspect)',
};

export const itemColor = (item: Item | null | undefined) =>
  !item ? 'var(--faint)' : TYPE_COLORS[item.type] ?? (item.tier && item.tier < 3 ? '#8f8ba3' : 'var(--gold)');

export const itemKind = (item: Item) => {
  if (item.slot === 'item') {
    if (item.type === 'God Specific') return 'Signature item';
    if (item.tier && item.tier < 3) return `Tier ${item.tier} component`;
    return `${item.type || 'Tier 3'} item`;
  }
  if (item.slot === 'starter') return `Starter · Tier ${item.tier ?? 1}`;
  return item.type;
};
