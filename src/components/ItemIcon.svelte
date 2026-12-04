<script lang="ts">
  import type { Item } from '../lib/game';
  import { showTip, hideTip, itemColor } from './tooltip.svelte.ts';

  let { item, size = 56, label = '' }: { item: Item | null | undefined; size?: number; label?: string } = $props();
</script>

<span
  class="icon"
  class:empty={!item}
  style:--s="{size}px"
  style:--c={itemColor(item)}
  onpointerenter={(e) => item && showTip(item, e)}
  onpointermove={(e) => item && showTip(item, e)}
  onpointerleave={hideTip}
  role="img"
  aria-label={item?.name ?? (label || 'Empty slot')}
>
  {#if item?.image}
    <img src={item.image} alt="" loading="lazy" draggable="false" />
  {:else if !item}
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v10M7 12h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
  {/if}
</span>

<style>
  .icon {
    position: relative;
    display: inline-grid;
    place-items: center;
    width: var(--s);
    height: var(--s);
    flex: none;
    border-radius: calc(var(--s) * 0.16);
    background: #0a0b12;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--c) 65%, transparent),
      0 0 0 3px rgba(0, 0, 0, 0.6),
      0 0 18px -4px color-mix(in srgb, var(--c) 55%, transparent);
    overflow: hidden;
  }
  .icon img { width: 100%; height: 100%; object-fit: cover; }
  .icon::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: linear-gradient(160deg, rgba(255, 255, 255, 0.18), transparent 38%);
    pointer-events: none;
  }
  .empty {
    color: var(--faint);
    background: repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.025) 0 6px, transparent 6px 12px), #0a0b12;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), 0 0 0 3px rgba(0, 0, 0, 0.5);
  }
  .empty svg { width: 40%; height: 40%; }
</style>
