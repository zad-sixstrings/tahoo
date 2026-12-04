<script lang="ts">
  import { tip, itemColor, itemKind } from './tooltip.svelte.ts';

  let el: HTMLDivElement | undefined = $state();
  let pos = $state({ left: 0, top: 0 });

  $effect(() => {
    if (!tip.item || !el) return;
    const { x, y } = tip;
    const w = el.offsetWidth, h = el.offsetHeight;
    const vw = window.innerWidth, vh = window.innerHeight;
    let left = x + 18, top = y + 18;
    if (left + w > vw - 12) left = Math.max(12, x - w - 18);
    if (top + h > vh - 12) top = Math.max(12, vh - h - 12);
    pos = { left, top };
  });
</script>

{#if tip.item}
  {@const item = tip.item}
  <div class="tip" bind:this={el} style:left="{pos.left}px" style:top="{pos.top}px" style:--c={itemColor(item)} role="tooltip">
    <header>
      {#if item.image}<img src={item.image} alt="" />{/if}
      <div>
        <h4>{item.name}</h4>
        <p class="kind">{itemKind(item)}</p>
      </div>
      {#if item.totalCost || item.cost}
        <span class="cost">
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="#e8c26a" stroke="#8a6420" /><circle cx="8" cy="8" r="3.5" fill="none" stroke="#8a6420" /></svg>
          {item.totalCost || item.cost}
        </span>
      {/if}
    </header>
    {#if item.stats.length}
      <ul class="stats">
        {#each item.stats as s}
          {#if s.value}
            <li><b>+{s.value}</b> {s.label}</li>
          {:else}
            <li class="sub">{s.label}</li>
          {/if}
        {/each}
      </ul>
    {/if}
    {#if item.passive}
      <section>
        <span class="lbl">{item.type === 'God Aspect' ? 'Kit changes' : 'Passive'}</span>
        <div class="wiki-text">{@html item.passive}</div>
      </section>
    {/if}
    {#if item.active}
      <section>
        <span class="lbl active">Active</span>
        <div class="wiki-text">{@html item.active}</div>
      </section>
    {/if}
  </div>
{/if}

<style>
  .tip {
    position: fixed;
    z-index: 1000;
    width: min(340px, calc(100vw - 24px));
    max-height: calc(100vh - 24px);
    overflow: hidden;
    pointer-events: none;
    padding: 14px 16px;
    border-radius: 12px;
    background: linear-gradient(180deg, rgba(24, 25, 40, 0.98), rgba(12, 13, 22, 0.98));
    border: 1px solid color-mix(in srgb, var(--c) 45%, transparent);
    box-shadow: 0 24px 60px -12px rgba(0, 0, 0, 0.9), 0 0 40px -18px var(--c);
    font-size: 0.86rem;
    animation: pop 0.12s ease-out;
  }
  @keyframes pop { from { opacity: 0; transform: translateY(4px); } }
  header { display: flex; gap: 12px; align-items: center; margin-bottom: 10px; }
  header img { width: 44px; height: 44px; border-radius: 8px; box-shadow: 0 0 0 1px var(--c); }
  header > div { flex: 1; min-width: 0; }
  h4 { margin: 0; font-family: var(--font-display); font-size: 1.02rem; letter-spacing: 0.03em; color: var(--text); }
  .kind { margin: 0; color: var(--c); font-size: 0.75rem; letter-spacing: 0.12em; text-transform: uppercase; }
  .cost { display: inline-flex; align-items: center; gap: 4px; color: var(--gold-hi); font-weight: 600; }
  .cost svg { width: 14px; height: 14px; }
  .stats { list-style: none; margin: 0 0 10px; padding: 10px 0 0; border-top: 1px solid rgba(255, 255, 255, 0.07); display: grid; gap: 2px; }
  .stats b { color: #9fe3a8; font-weight: 600; }
  .stats .sub { color: var(--gold); font-weight: 600; margin-top: 4px; }
  section { padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.07); color: #cfc9da; }
  section + section { margin-top: 8px; }
  .lbl { display: block; font-size: 0.68rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--gold); margin-bottom: 4px; }
  .lbl.active { color: var(--relic); }
</style>
