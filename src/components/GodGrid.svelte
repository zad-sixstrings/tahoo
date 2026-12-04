<script lang="ts">
  import type { God } from '../lib/game';
  import { onMount } from 'svelte';

  let {
    gods,
    counts,
    roleIcons,
    roles,
  }: { gods: God[]; counts: Record<string, number>; roleIcons: Record<string, string>; roles: readonly string[] } = $props();

  let query = $state('');
  let role = $state<string | null>(null);
  let damage = $state<string | null>(null);
  let onlyBuilds = $state(false);

  const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

  // With a query, gods whose name starts with it come first, then name matches, then title/pantheon matches.
  const rank = (g: God, q: string) => {
    const n = norm(g.name);
    return n.startsWith(q) ? 0 : n.includes(q) ? 1 : 2;
  };

  const filtered = $derived(
    gods.filter((g) => {
      if (role && !g.roles.includes(role)) return false;
      if (damage && g.damage !== damage) return false;
      if (onlyBuilds && !counts[g.slug]) return false;
      if (query) {
        const q = norm(query.trim());
        return norm(`${g.name} ${g.title} ${g.pantheon}`).includes(q);
      }
      return true;
    }),
  );
  const shown = $derived.by(() => {
    const q = norm(query.trim());
    return q ? [...filtered].sort((a, b) => rank(a, q) - rank(b, q)) : filtered;
  });

  const withBuilds = $derived(Object.values(counts).filter(Boolean).length);

  function tilt(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - 0.5) * -10}deg`);
    el.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 12}deg`);
    el.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
    el.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
  }
  function untilt(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    el.style.removeProperty('--rx');
    el.style.removeProperty('--ry');
  }

  let search: HTMLInputElement | undefined = $state();

  // On a desktop, the search box is ready to type into as soon as the page opens.
  onMount(() => {
    if (matchMedia('(pointer: fine)').matches && !location.hash) search?.focus({ preventScroll: true });
  });

  function onSearchKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && query.trim() && shown[0]) {
      e.preventDefault();
      location.href = `/god/${shown[0].slug}`;
    } else if (e.key === 'Escape') {
      query = '';
    }
  }

  function onKey(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(target.tagName)) {
      e.preventDefault();
      document.getElementById('god-search')?.focus();
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="toolbar">
  <label class="search">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2" /><path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
    <input
      id="god-search"
      class="input"
      type="search"
      placeholder="Search gods…"
      bind:value={query}
      bind:this={search}
      onkeydown={onSearchKey}
      autocomplete="off"
      enterkeyhint="go"
    />
    {#if query.trim() && shown[0]}
      <kbd class="go">↵ {shown[0].name}</kbd>
    {:else}
      <kbd>/</kbd>
    {/if}
  </label>

  <div class="filters" role="group" aria-label="Filter by role">
    <button class="pill" class:on={!role} onclick={() => (role = null)}>All roles</button>
    {#each roles as r}
      <button class="pill" class:on={role === r} onclick={() => (role = role === r ? null : r)} aria-pressed={role === r}>
        {#if roleIcons[r]}<img src={roleIcons[r]} alt="" />{/if}{r}
      </button>
    {/each}
  </div>

  <div class="filters" role="group" aria-label="Filter by damage">
    <button class="pill magic" class:on={damage === 'Magical'} onclick={() => (damage = damage === 'Magical' ? null : 'Magical')} aria-pressed={damage === 'Magical'}>Magical</button>
    <button class="pill phys" class:on={damage === 'Physical'} onclick={() => (damage = damage === 'Physical' ? null : 'Physical')} aria-pressed={damage === 'Physical'}>Physical</button>
    <button class="pill saved" class:on={onlyBuilds} onclick={() => (onlyBuilds = !onlyBuilds)} aria-pressed={onlyBuilds} disabled={!withBuilds}>
      ★ Has drip{withBuilds ? ` (${withBuilds})` : ''}
    </button>
  </div>
  <span class="count">{shown.length} {shown.length === 1 ? 'god' : 'gods'}</span>
</div>

<ul class="grid">
  {#each shown as g, i (g.slug)}
    <li style:--d="{Math.min(i, 24) * 22}ms">
      <a href="/god/{g.slug}" class="card" class:magic={g.damage === 'Magical'} onpointermove={tilt} onpointerleave={untilt}>
        <div class="art">
          {#if g.card}
            <img src={g.card} alt="" loading={i < 12 ? 'eager' : 'lazy'} />
          {:else if g.icon}
            <img src={g.icon} alt="" loading="lazy" />
          {/if}
        </div>
        <div class="shine"></div>
        {#if counts[g.slug]}
          <span class="badge" title="{counts[g.slug]} saved builds">{counts[g.slug]}</span>
        {/if}
        <div class="info">
          <div class="roles">
            {#each g.roles as r}
              {#if roleIcons[r]}<img src={roleIcons[r]} alt={r} title={r} />{/if}
            {/each}
          </div>
          <h3 class="display">{g.name}</h3>
          <p>{g.title || g.pantheon}</p>
        </div>
      </a>
    </li>
  {:else}
    <li class="none">No god by that name. (Tahuti is an item, not a god. We checked.)</li>
  {/each}
</ul>

<style>
  .toolbar {
    position: sticky;
    top: 68px;
    z-index: 20;
    display: flex;
    flex-wrap: wrap;
    gap: 10px 14px;
    align-items: center;
    margin: 0 -16px 16px;
    padding: 10px 16px;
    background: linear-gradient(180deg, rgba(6, 7, 12, 0.94), rgba(6, 7, 12, 0.82));
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  }
  .search { position: relative; flex: 1 1 280px; max-width: 420px; }
  .search svg { position: absolute; left: 14px; top: 50%; width: 18px; height: 18px; transform: translateY(-50%); color: var(--muted); pointer-events: none; }
  .search input { padding-left: 42px; padding-right: 42px; border-radius: 999px; }
  .search kbd.go { color: #1b1405; background: var(--gold); border-color: var(--gold); max-width: 50%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .search kbd {
    position: absolute; right: 12px; top: 50%; transform: translateY(-50%);
    font: 600 0.75rem var(--font-body); color: var(--faint);
    border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 6px; padding: 1px 7px;
  }
  .filters { display: flex; flex-wrap: wrap; gap: 6px; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 7px 14px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    background: rgba(255, 255, 255, 0.03);
    color: var(--muted);
    font-size: 0.88rem;
    font-weight: 500;
    cursor: var(--cursor-pointer);
    transition: all 0.18s ease;
  }
  .pill img { width: 18px; height: 18px; }
  .pill:hover:not(:disabled) { color: var(--text); border-color: rgba(255, 255, 255, 0.2); }
  .pill.on { color: #1b1405; background: var(--gold); border-color: var(--gold); }
  .pill.on img { filter: brightness(0.2); }
  .pill.magic.on { background: var(--magic); border-color: var(--magic); }
  .pill.phys.on { background: var(--phys); border-color: var(--phys); }
  .pill:disabled { opacity: 0.4; cursor: var(--cursor); }

  .count { margin-left: auto; color: var(--faint); font-size: 0.78rem; letter-spacing: 0.1em; text-transform: uppercase; }

  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
    gap: 12px;
  }
  .grid li { animation: rise 0.5s both; animation-delay: var(--d); perspective: 900px; }
  .none { grid-column: 1 / -1; padding: 60px 0; text-align: center; color: var(--muted); }

  .card {
    --c: var(--phys);
    position: relative;
    display: block;
    aspect-ratio: 2 / 3;
    border-radius: 14px;
    overflow: hidden;
    background: #0d0e17;
    transform: rotateX(var(--rx, 0)) rotateY(var(--ry, 0));
    transform-style: preserve-3d;
    transition: transform 0.25s ease, box-shadow 0.3s ease;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.07), 0 16px 34px -18px #000;
  }
  .card.magic { --c: var(--magic); }
  .card:hover, .card:focus-visible {
    box-shadow:
      0 0 0 1px var(--gold),
      0 0 0 4px rgba(232, 194, 106, 0.12),
      0 26px 50px -20px color-mix(in srgb, var(--c) 60%, transparent);
  }
  .art { position: absolute; inset: 0; }
  .art img { width: 100%; height: 100%; object-fit: cover; transform: scale(1.02); transition: transform 0.6s cubic-bezier(.2,.7,.2,1), filter 0.4s; filter: saturate(0.9); }
  .card:hover .art img { transform: scale(1.09); filter: saturate(1.1); }
  .card::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(180deg, transparent 45%, rgba(6, 7, 12, 0.7) 72%, rgba(6, 7, 12, 0.97)),
      linear-gradient(0deg, color-mix(in srgb, var(--c) 22%, transparent), transparent 40%);
    pointer-events: none;
  }
  .shine {
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    opacity: 0;
    background: radial-gradient(circle at var(--mx, 50%) var(--my, 30%), rgba(255, 236, 190, 0.28), transparent 45%);
    transition: opacity 0.3s;
    mix-blend-mode: overlay;
  }
  .card:hover .shine { opacity: 1; }
  .badge {
    position: absolute;
    z-index: 3;
    top: 10px;
    right: 10px;
    min-width: 28px;
    height: 28px;
    padding: 0 8px;
    display: grid;
    place-items: center;
    border-radius: 999px;
    font-weight: 700;
    font-size: 0.85rem;
    color: #1b1405;
    background: linear-gradient(180deg, #ffe7ab, #e8c26a 60%, #b98a35);
    box-shadow: 0 4px 14px -2px rgba(232, 194, 106, 0.6);
  }
  .info { position: absolute; z-index: 3; left: 0; right: 0; bottom: 0; padding: 10px 10px 11px; }
  .roles { display: flex; gap: 3px; margin-bottom: 4px; }
  .roles img { width: 17px; height: 17px; filter: drop-shadow(0 1px 2px #000); }
  h3 { margin: 0; font-size: 0.98rem; line-height: 1.15; color: #fff; text-shadow: 0 2px 10px #000; }
  .info p { margin: 2px 0 0; font-size: 0.76rem; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  @media (max-width: 640px) {
    .toolbar { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
    .search { flex: 0 0 min(260px, 70vw); }
    .filters { flex-wrap: nowrap; }
    .pill { white-space: nowrap; }
    .count, .search kbd:not(.go) { display: none; }
  }
  @media (max-width: 520px) {
    .grid { grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .info { padding: 7px 7px 8px; }
    .info p { display: none; }
    h3 { font-size: 0.85rem; }
    .badge { top: 6px; right: 6px; min-width: 22px; height: 22px; font-size: 0.72rem; padding: 0 6px; }
  }
</style>
