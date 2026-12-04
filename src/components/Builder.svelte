<script lang="ts">
  import { onMount } from 'svelte';
  import type { Build } from '../lib/builds';
  import { aspectItem, type God, type Item, type Slot } from '../lib/game';
  import ItemIcon from './ItemIcon.svelte';
  import Tooltip from './Tooltip.svelte';
  import { hideTip, itemColor } from './tooltip.svelte.ts';

  let {
    god,
    items,
    build = null,
    authors = [],
    roles,
    roleIcons,
  }: {
    god: God;
    items: Item[];
    build?: Build | null;
    authors?: string[];
    roles: readonly string[];
    roleIcons: Record<string, string>;
  } = $props();

  type Target = { kind: Slot; index: number };

  const bySlug = new Map(items.map((i) => [i.slug, i]));
  const get = (s: string | null | undefined) => (s ? bySlug.get(s) ?? null : null);

  let savedAuthor = $state('');
  onMount(() => {
    try { savedAuthor = localStorage.getItem('tahoo:author') ?? ''; } catch {}
    if (!build && !author && savedAuthor) author = savedAuthor;
  });

  // ---- build state
  let name = $state(build?.name ?? '');
  let author = $state(build?.author ?? '');
  let role = $state(build?.role ?? (god.roles.length === 1 ? god.roles[0] : ''));
  let notes = $state(build?.notes ?? '');
  let starter = $state<Item | null>(get(build?.starter));
  let slots = $state<(Item | null)[]>(Array.from({ length: 6 }, (_, i) => get(build?.items?.[i])));
  let relic = $state<Item | null>(get(build?.relic));
  let curio = $state<Item | null>(get(build?.curio));
  let aspect = $state(!!build?.aspect);
  const aspectAsItem = $derived(aspectItem(god));

  let selected = $state<Target>(!build?.starter ? { kind: 'starter', index: 0 } : { kind: 'item', index: Math.max(0, slots.findIndex((s) => !s)) });
  let saving = $state(false);
  let error = $state('');
  let dirty = $state(false);
  let flash = $state<string | null>(null);
  let deleteDialog: HTMLDialogElement | undefined = $state();

  // ---- picker state
  let tab = $state<Slot>(selected.kind);
  let query = $state('');
  let typeFilter = $state<string>('All');
  let tierFilter = $state<'3' | 'parts'>('3');
  let tag = $state<string | null>(null);

  const signature = items.filter((i) => i.god === god.slug);
  const counts = {
    starter: items.filter((i) => i.slot === 'starter').length,
    item: items.filter((i) => i.slot === 'item').length,
    relic: items.filter((i) => i.slot === 'relic').length,
    curio: items.filter((i) => i.slot === 'curio').length,
  };
  const TABS: { kind: Slot; label: string }[] = [
    { kind: 'starter', label: 'Starters' },
    { kind: 'item', label: 'Items' },
    { kind: 'relic', label: 'Relics' },
    { kind: 'curio', label: 'Curios' },
  ];
  const TYPES = ['All', 'Offensive', 'Defensive', 'Hybrid', ...(signature.length ? ['Signature'] : [])];

  // Stat tags that actually help narrow things down, most common first
  const TAGS = (() => {
    const c = new Map<string, number>();
    for (const i of items) if (i.slot === 'item' && i.tier === 3) for (const t of i.tags) c.set(t, (c.get(t) ?? 0) + 1);
    return [...c].filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).map(([t]) => t);
  })();

  const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

  const pickerItems = $derived.by(() => {
    const q = norm(query.trim());
    return items.filter((i) => {
      if (i.slot !== tab) return false;
      if (q) {
        const hay = norm(`${i.name} ${i.type} ${i.tags.join(' ')} ${i.stats.map((s) => s.label).join(' ')}`);
        if (!hay.includes(q)) return false;
      }
      if (tab !== 'item') return true;
      if (typeFilter === 'Signature') return i.god === god.slug;
      if (typeFilter !== 'All' && i.type !== typeFilter) return false;
      if (!q && typeFilter === 'All' && i.god) return tierFilter === '3';
      if (tierFilter === '3' ? !(i.tier === 3 || i.god) : !(i.tier && i.tier < 3)) return false;
      if (tag && !i.tags.includes(tag)) return false;
      return true;
    });
  });

  const used = $derived(new Set([starter, ...slots, relic, curio].filter(Boolean).map((i) => i!.slug)));

  const totalGold = $derived([starter, ...slots, relic, curio].reduce((s, i) => s + (i ? i.totalCost || i.cost : 0), 0));

  const statTotals = $derived.by(() => {
    const map = new Map<string, { label: string; value: number; pct: boolean }>();
    for (const i of [starter, ...slots]) {
      if (!i) continue;
      for (const s of i.stats) {
        const n = parseFloat(s.value);
        if (!s.value || Number.isNaN(n)) continue;
        const pct = s.value.includes('%');
        const key = `${s.label}${pct ? '%' : ''}`;
        const cur = map.get(key) ?? { label: s.label, value: 0, pct };
        cur.value += n;
        map.set(key, cur);
      }
    }
    return [...map.values()].sort((a, b) => b.value - a.value);
  });

  const filledCount = $derived(slots.filter(Boolean).length + (starter ? 1 : 0) + (relic ? 1 : 0) + (curio ? 1 : 0));

  // ---- slot helpers
  function getSlot(t: Target): Item | null {
    if (t.kind === 'starter') return starter;
    if (t.kind === 'relic') return relic;
    if (t.kind === 'curio') return curio;
    return slots[t.index];
  }
  function setSlot(t: Target, item: Item | null) {
    dirty = true;
    if (t.kind === 'starter') starter = item;
    else if (t.kind === 'relic') relic = item;
    else if (t.kind === 'curio') curio = item;
    else slots[t.index] = item;
  }

  function select(t: Target) {
    hideTip();
    selected = t;
    tab = t.kind;
    if (t.kind !== 'item') { typeFilter = 'All'; }
  }

  // On phones the picker sits below the build: jump to it when a square is tapped.
  function selectAndReveal(t: Target) {
    select(t);
    if (window.matchMedia('(max-width: 960px)').matches) {
      document.querySelector('.picker')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function nextEmpty(): Target {
    if (!starter) return { kind: 'starter', index: 0 };
    const i = slots.findIndex((s) => !s);
    if (i !== -1) return { kind: 'item', index: i };
    if (!relic) return { kind: 'relic', index: 0 };
    if (!curio) return { kind: 'curio', index: 0 };
    return selected;
  }

  function place(item: Item, target?: Target) {
    hideTip();
    if (item.slot === 'item') {
      const at = slots.findIndex((s) => s?.slug === item.slug);
      if (at !== -1 && !(target && target.kind === 'item' && target.index === at)) {
        // Already in the build: dropping it elsewhere moves it, clicking just highlights it.
        if (target?.kind === 'item') {
          const other = slots[target.index];
          slots[target.index] = item;
          slots[at] = other;
          dirty = true;
        } else {
          flash = `item-${at}`;
          setTimeout(() => (flash = null), 700);
        }
        return;
      }
    }
    let t = target;
    if (!t) {
      if (selected.kind === item.slot) t = selected;
      else if (item.slot === 'item') {
        const i = slots.findIndex((s) => !s);
        t = { kind: 'item', index: i === -1 ? 5 : i };
      } else t = { kind: item.slot, index: 0 };
    }
    if (t.kind !== item.slot) return;
    setSlot(t, item);
    flash = `${t.kind}-${t.index}`;
    setTimeout(() => (flash = null), 500);
    const n = nextEmpty();
    selected = n;
    if (n.kind !== tab && !query) tab = n.kind;
  }

  function clear(t: Target, e?: Event) {
    e?.stopPropagation();
    hideTip();
    setSlot(t, null);
    select(t);
  }

  function clearAll() {
    starter = null; relic = null; curio = null;
    slots = Array(6).fill(null);
    dirty = true;
    select({ kind: 'starter', index: 0 });
  }

  // ---- drag & drop
  let drag = $state<{ item: Item; from: Target | null } | null>(null);
  let over = $state<string | null>(null);

  function dragStart(e: DragEvent, item: Item, from: Target | null) {
    drag = { item, from };
    hideTip();
    e.dataTransfer?.setData('text/plain', item.slug);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }
  function dragEnd() { drag = null; over = null; }

  function canDrop(t: Target) {
    return !!drag && drag.item.slot === t.kind;
  }
  function dragOver(e: DragEvent, t: Target) {
    if (!canDrop(t)) return;
    e.preventDefault();
    over = `${t.kind}-${t.index}`;
  }
  function drop(e: DragEvent, t: Target) {
    e.preventDefault();
    if (!drag || !canDrop(t)) return;
    const { item, from } = drag;
    if (from && from.kind === 'item' && t.kind === 'item') {
      const other = slots[t.index];
      slots[t.index] = item;
      slots[from.index] = other;
      dirty = true;
    } else {
      place(item, t);
    }
    dragEnd();
  }
  function dropOnPicker(e: DragEvent) {
    if (!drag?.from) return;
    e.preventDefault();
    setSlot(drag.from, null);
    dragEnd();
  }

  function slotKey(e: KeyboardEvent, t: Target) {
    if ((e.key === 'Delete' || e.key === 'Backspace') && getSlot(t)) {
      e.preventDefault();
      clear(t);
    }
  }

  // ---- save / delete
  async function save() {
    error = '';
    if (!name.trim()) {
      error = 'Your build needs a name. “Untitled 47” is not a vibe.';
      document.getElementById('build-name')?.focus();
      return;
    }
    if (!filledCount) { error = 'An empty build? Bold strategy. Add at least one item.'; return; }
    saving = true;
    try {
      const body = {
        god: god.slug,
        name, author, role, notes,
        starter: starter?.slug ?? null,
        items: slots.map((s) => s?.slug ?? null),
        relic: relic?.slug ?? null,
        curio: curio?.slug ?? null,
        aspect,
      };
      const res = await fetch(build ? `/api/builds/${build.id}` : '/api/builds', {
        method: build ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Saving failed (${res.status}). Blame the jungler.`);
      try { if (author.trim()) localStorage.setItem('tahoo:author', author.trim()); } catch {}
      dirty = false;
      window.location.href = `/god/${god.slug}?saved=${data.id}`;
    } catch (e) {
      error = (e as Error).message;
      saving = false;
    }
  }

  async function remove() {
    if (!build) return;
    saving = true;
    const res = await fetch(`/api/builds/${build.id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
    }).catch(() => null);
    if (res && (res.ok || res.status === 404)) {
      dirty = false;
      window.location.href = `/god/${god.slug}`;
    } else {
      error = 'The build dodged the yeet. Try again?';
      saving = false;
      deleteDialog?.close();
    }
  }

  function onKey(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      save();
    }
  }

  const fmt = (n: number) => (Number.isInteger(n) ? n : n.toFixed(1));
  const allAuthors = $derived([...new Set([...authors, savedAuthor].filter(Boolean))].sort());
</script>

<svelte:window
  onkeydown={onKey}
  onbeforeunload={(e) => { if (dirty) { e.preventDefault(); } }}
/>

<Tooltip />

<div class="forge">
  <!-- ================= LEFT: the build -->
  <section class="build panel">
    <label class="name">
      <span class="sr">Build name</span>
      <input
        id="build-name"
        class="name-input display"
        placeholder="Name your masterpiece…"
        maxlength="60"
        bind:value={name}
        oninput={() => (dirty = true)}
      />
    </label>

    <div class="who">
      <div class="field">
        <span>Role</span>
        <div class="roles">
          {#each roles as r}
            <button
              type="button"
              class="role"
              class:on={role === r}
              class:main={god.roles.includes(r)}
              onclick={() => { role = role === r ? '' : r; dirty = true; }}
              aria-pressed={role === r}
              title={r}
            >
              {#if roleIcons[r]}<img src={roleIcons[r]} alt="" />{/if}
              <span>{r}</span>
            </button>
          {/each}
        </div>
      </div>
      <div class="field">
        <span>Made by</span>
        <div class="author">
          <input class="input" placeholder="Your name" maxlength="30" bind:value={author} oninput={() => (dirty = true)} list="authors" />
          <datalist id="authors">
            {#each allAuthors as a}<option value={a}></option>{/each}
          </datalist>
          {#each allAuthors.slice(0, 3) as a}
            {#if a !== author}
              <button type="button" class="chip pick" onclick={() => { author = a; dirty = true; }}>{a}</button>
            {/if}
          {/each}
        </div>
      </div>
    </div>

    <!-- slots -->
    <div class="altar">
      <div class="slot-group">
        <span class="lbl">Starter</span>
        {@render slotBtn({ kind: 'starter', index: 0 }, starter, 'Starter')}
      </div>
      <div class="slot-group items">
        <span class="lbl">Items <em>{slots.filter(Boolean).length}/6</em></span>
        <div class="six">
          {#each slots as s, i}
            {@render slotBtn({ kind: 'item', index: i }, s, `${i + 1}`)}
          {/each}
        </div>
      </div>
      <div class="slot-group">
        <span class="lbl">Relic</span>
        {@render slotBtn({ kind: 'relic', index: 0 }, relic, 'Relic')}
      </div>
      <div class="slot-group">
        <span class="lbl">Curio</span>
        {@render slotBtn({ kind: 'curio', index: 0 }, curio, 'Curio')}
      </div>
    </div>
    {#if god.aspect && aspectAsItem}
      <button
        type="button"
        class="aspect"
        class:on={aspect}
        aria-pressed={aspect}
        onclick={() => { aspect = !aspect; dirty = true; }}
      >
        <ItemIcon item={aspectAsItem} size={52} label="Aspect" />
        <span class="aspect-text">
          <small>God Aspect · {aspect ? 'On' : 'Off'}</small>
          <b>{god.aspect.name}</b>
          <em>{aspect ? 'Different kit, different build. Locked in.' : 'Playing the standard kit. Tap to go Aspect.'}</em>
        </span>
        <span class="switch" aria-hidden="true"><i></i></span>
      </button>
    {/if}
    <p class="hint">
      Tap a square, then an item. Or drag stuff in like a pro. Drag between squares to reorder.
      {#if filledCount}<button type="button" class="link" onclick={clearAll}>Clear all</button>{/if}
    </p>

    <!-- summary -->
    <div class="summary">
      <div class="gold-total">
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="#e8c26a" stroke="#8a6420" /><circle cx="8" cy="8" r="3.5" fill="none" stroke="#8a6420" /></svg>
        <div>
          <b>{totalGold.toLocaleString()}</b>
          <span>total gold</span>
        </div>
      </div>
      {#if statTotals.length}
        <ul class="totals">
          {#each statTotals as s (s.label + s.pct)}
            <li><b>+{fmt(s.value)}{s.pct ? '%' : ''}</b> {s.label}</li>
          {/each}
        </ul>
      {:else}
        <p class="muted">Stats looking a bit minion-level. Add items!</p>
      {/if}
    </div>

    <label class="field notes">
      <span>Notes</span>
      <textarea class="input" rows="3" maxlength="2000" placeholder="Buy order, matchups, “DON'T FORGET YOUR RELIC”…" bind:value={notes} oninput={() => (dirty = true)}></textarea>
    </label>

    {#if error}<p class="error" role="alert">{error}</p>{/if}

    <div class="actions">
      {#if build}
        <button type="button" class="btn btn-ghost del" onclick={() => deleteDialog?.showModal()} disabled={saving}>Delete</button>
      {/if}
      <a class="btn btn-ghost" href="/god/{god.slug}">Cancel</a>
      <button type="button" class="btn btn-primary" onclick={save} disabled={saving}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17l9-10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
        {saving ? 'Locking in…' : build ? 'Save changes' : 'Lock it in'}
      </button>
    </div>
  </section>

  <!-- ================= RIGHT: item picker -->
  <section class="picker panel" ondragover={(e) => drag?.from && e.preventDefault()} ondrop={dropOnPicker} aria-label="Item picker">
    <div class="tabs" role="tablist">
      {#each TABS as t}
        <button
          type="button"
          role="tab"
          class="tab"
          class:on={tab === t.kind}
          aria-selected={tab === t.kind}
          onclick={() => { hideTip(); tab = t.kind; if (selected.kind !== t.kind) selected = t.kind === 'item' ? { kind: 'item', index: Math.max(0, slots.findIndex((s) => !s)) } : { kind: t.kind, index: 0 }; }}
        >
          {t.label}<small>{counts[t.kind]}</small>
        </button>
      {/each}
    </div>

    <div class="filters">
      <label class="search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2" /><path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
        <input class="input" type="search" placeholder="Search items or stats…" bind:value={query} autocomplete="off" />
      </label>
      {#if tab === 'item'}
        <div class="seg">
          {#each TYPES as t}
            <button type="button" class:on={typeFilter === t} class={t.toLowerCase()} onclick={() => (typeFilter = t)}>{t}</button>
          {/each}
        </div>
        {#if typeFilter !== 'Signature'}
          <div class="seg small">
            <button type="button" class:on={tierFilter === '3'} onclick={() => (tierFilter = '3')}>Tier 3</button>
            <button type="button" class:on={tierFilter === 'parts'} onclick={() => (tierFilter = 'parts')}>Components</button>
          </div>
          <div class="tags">
            {#each TAGS as t}
              <button type="button" class="tag" class:on={tag === t} onclick={() => (tag = tag === t ? null : t)}>{t}</button>
            {/each}
          </div>
        {/if}
      {/if}
    </div>

    <ul class="grid">
      {#each pickerItems as item (item.slug)}
        {@const inBuild = used.has(item.slug)}
        <li>
          <button
            type="button"
            class="tile"
            class:in={inBuild}
            style:--c={itemColor(item)}
            draggable="true"
            ondragstart={(e) => dragStart(e, item, null)}
            ondragend={dragEnd}
            onclick={() => place(item)}
          >
            <ItemIcon {item} size={54} />
            <span class="t-name">{item.name}</span>
            <span class="t-cost">{(item.totalCost || item.cost) ? (item.totalCost || item.cost).toLocaleString() : "Free"}</span>
            {#if inBuild}<span class="in-badge">In build</span>
            {:else if item.slug === 'rod-of-tahuti'}<span class="in-badge tahoo-badge">Tahoo!</span>{/if}
          </button>
        </li>
      {:else}
        <li class="none">Nothing here. Even Tahuti can't save this search.</li>
      {/each}
    </ul>
  </section>
</div>

<dialog bind:this={deleteDialog} class="panel">
  <h3 class="display">Yeet this build?</h3>
  <p>“<b>{build?.name}</b>” will be gone for everyone. No take-backsies.</p>
  <div class="d-actions">
    <button class="btn btn-ghost" onclick={() => deleteDialog?.close()}>Nah, keep it</button>
    <button class="btn btn-danger" onclick={remove} disabled={saving}>Yeet it</button>
  </div>
</dialog>

{#snippet slotBtn(t: Target, item: Item | null, label: string)}
  {@const key = `${t.kind}-${t.index}`}
  <div
    class="slot"
    class:sel={selected.kind === t.kind && selected.index === t.index}
    class:filled={!!item}
    class:can={drag && drag.item.slot === t.kind}
    class:over={over === key}
    class:flash={flash === key}
    style:--c={itemColor(item)}
    ondragover={(e) => dragOver(e, t)}
    ondragleave={() => over === key && (over = null)}
    ondrop={(e) => drop(e, t)}
    role="group"
  >
    <button
      type="button"
      class="slot-btn"
      draggable={!!item}
      ondragstart={(e) => item && dragStart(e, item, t)}
      ondragend={dragEnd}
      onclick={() => selectAndReveal(t)}
      onkeydown={(e) => slotKey(e, t)}
      aria-label={item ? `${label}: ${item.name}` : `Empty ${label} slot`}
    >
      <ItemIcon {item} size={t.kind === 'item' ? 64 : 58} {label} />
      {#if t.kind === 'item'}<span class="num">{label}</span>{/if}
    </button>
    {#if item}
      <button type="button" class="x" onclick={(e) => clear(t, e)} aria-label="Remove {item.name}">×</button>
    {/if}
  </div>
{/snippet}

<style>
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .forge {
    display: grid;
    grid-template-columns: minmax(380px, 470px) 1fr;
    gap: 22px;
    align-items: start;
  }

  /* ---------- build panel */
  .build { position: sticky; top: 86px; padding: 22px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; min-width: 0; }
  .name-input {
    width: 100%;
    background: none;
    border: none;
    border-bottom: 1px solid var(--line);
    padding: 4px 0 10px;
    font-size: 1.6rem;
    color: var(--gold-hi);
    transition: border-color 0.2s;
  }
  .name-input::placeholder { color: #5f5a48; }
  .name-input:focus { outline: none; border-color: var(--gold); }

  .who { display: grid; gap: 14px; }
  .roles { display: flex; flex-wrap: wrap; gap: 6px; }
  .role {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 6px 12px 6px 8px; border-radius: 999px; cursor: var(--cursor-pointer);
    border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.03);
    color: var(--muted); font-size: 0.86rem; transition: all 0.15s;
  }
  .role img { width: 20px; height: 20px; opacity: 0.7; }
  .role.main { color: var(--text); border-color: rgba(232, 194, 106, 0.25); }
  .role:hover { border-color: rgba(255, 255, 255, 0.25); }
  .role.on { background: var(--gold); border-color: var(--gold); color: #1b1405; font-weight: 600; }
  .role.on img { opacity: 1; filter: brightness(0.15); }
  .author { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .author .input { flex: 1 1 160px; }
  .pick { cursor: var(--cursor-pointer); padding: 0.4em 0.9em; }
  .pick:hover { color: var(--text); border-color: var(--gold); }

  .altar {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 16px 18px;
    padding: 18px;
    border-radius: 12px;
    background:
      radial-gradient(300px 120px at 50% 0%, rgba(232, 194, 106, 0.09), transparent),
      rgba(0, 0, 0, 0.28);
    border: 1px solid rgba(255, 255, 255, 0.05);
  }
  .slot-group { display: grid; gap: 8px; align-content: start; }
  .slot-group.items { grid-row: span 2; }
  .lbl { font-size: 0.68rem; letter-spacing: 0.22em; text-transform: uppercase; color: var(--muted); }
  .lbl em { font-style: normal; color: var(--gold); margin-left: 4px; }
  .six { display: grid; grid-template-columns: repeat(3, 64px); gap: 14px 12px; }
  .altar > .slot-group:nth-child(3), .altar > .slot-group:nth-child(4) { grid-column: 1; }
  .altar > .slot-group:nth-child(2) { grid-column: 2; grid-row: 1 / span 3; justify-self: center; }

  .aspect {
    display: flex; align-items: center; gap: 14px; width: 100%;
    margin-top: 12px; padding: 10px 14px 10px 10px;
    border-radius: 12px; text-align: left; color: var(--text); font: inherit;
    background: rgba(0, 0, 0, 0.28);
    border: 1px solid rgba(255, 255, 255, 0.06);
    transition: border-color 0.2s, background 0.2s, box-shadow 0.3s;
  }
  .aspect :global(.icon) { filter: grayscale(0.85) brightness(0.7); transition: filter 0.3s; }
  .aspect:hover { border-color: rgba(143, 214, 255, 0.35); }
  .aspect.on {
    border-color: color-mix(in srgb, var(--aspect) 55%, transparent);
    background:
      radial-gradient(260px 90px at 0% 50%, color-mix(in srgb, var(--aspect) 16%, transparent), transparent),
      rgba(0, 0, 0, 0.3);
    box-shadow: 0 0 24px -10px var(--aspect);
  }
  .aspect.on :global(.icon) { filter: none; }
  .aspect-text { display: grid; flex: 1; min-width: 0; line-height: 1.25; }
  .aspect-text small { font-size: 0.66rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted); }
  .aspect.on .aspect-text small { color: var(--aspect); }
  .aspect-text b { font-family: var(--font-display); font-weight: 600; font-size: 1.02rem; }
  .aspect-text em { font-style: normal; font-size: 0.8rem; color: var(--faint); }
  .switch {
    flex: none; position: relative; width: 42px; height: 24px; border-radius: 999px;
    background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.12);
    transition: background 0.25s, border-color 0.25s;
  }
  .switch i {
    position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%;
    background: var(--muted); transition: transform 0.25s cubic-bezier(.3, 1.5, .5, 1), background 0.25s;
  }
  .aspect.on .switch { background: color-mix(in srgb, var(--aspect) 30%, transparent); border-color: var(--aspect); }
  .aspect.on .switch i { transform: translateX(18px); background: var(--aspect); box-shadow: 0 0 10px var(--aspect); }

  .slot { position: relative; width: max-content; border-radius: 12px; transition: transform 0.15s; }
  .slot-btn {
    position: relative; display: block; padding: 0; border: none; background: none; cursor: var(--cursor-pointer);
    border-radius: 12px;
  }
  .slot-btn:hover { transform: translateY(-2px); }
  .slot.sel .slot-btn::before {
    content: ''; position: absolute; inset: -6px; border-radius: 15px;
    border: 1.5px solid var(--gold);
    box-shadow: 0 0 20px -2px rgba(232, 194, 106, 0.6), inset 0 0 12px rgba(232, 194, 106, 0.25);
    animation: breathe 2.2s ease-in-out infinite;
  }
  @keyframes breathe { 50% { box-shadow: 0 0 30px 0 rgba(232, 194, 106, 0.85), inset 0 0 14px rgba(232, 194, 106, 0.35); } }
  .slot.can .slot-btn { outline: 1.5px dashed rgba(232, 194, 106, 0.6); outline-offset: 4px; }
  .slot.over { transform: scale(1.08); }
  .slot.over .slot-btn { outline-style: solid; outline-color: var(--gold-hi); }
  .slot.flash { animation: flashy 0.6s ease-out; }
  @keyframes flashy { 0% { transform: scale(1.15); filter: brightness(1.6); } 100% { transform: none; filter: none; } }
  .num {
    position: absolute; left: 50%; bottom: -8px; transform: translateX(-50%);
    font-size: 0.62rem; font-weight: 700; color: var(--muted);
    background: var(--panel-solid); border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 999px; padding: 0 6px; line-height: 1.5;
  }
  .slot.sel .num { color: #1b1405; background: var(--gold); border-color: var(--gold); }
  .x {
    position: absolute; top: -8px; right: -8px; width: 22px; height: 22px;
    display: grid; place-items: center; padding: 0 0 2px;
    border-radius: 50%; border: 1px solid rgba(255, 255, 255, 0.2);
    background: #1d1e2c; color: var(--muted); font-size: 15px; line-height: 1; cursor: var(--cursor-pointer);
    opacity: 0; transform: scale(0.8); transition: all 0.15s;
  }
  .slot:hover .x, .slot.sel .x, .x:focus-visible { opacity: 1; transform: none; }
  .x:hover { background: var(--danger); color: #fff; border-color: var(--danger); }
  @media (hover: none) { .x { opacity: 1; transform: none; } }

  .hint { margin: -6px 0 0; font-size: 0.8rem; color: var(--faint); }
  .link { background: none; border: none; padding: 0; color: var(--muted); text-decoration: underline; cursor: var(--cursor-pointer); font-size: inherit; margin-left: 4px; }
  .link:hover { color: var(--danger); }

  .summary {
    display: grid; grid-template-columns: auto 1fr; gap: 16px; align-items: start;
    padding: 14px 16px; border-radius: 12px;
    background: rgba(255, 255, 255, 0.025); border: 1px solid rgba(255, 255, 255, 0.05);
  }
  .gold-total { display: flex; gap: 10px; align-items: center; padding-right: 16px; border-right: 1px solid rgba(255, 255, 255, 0.07); }
  .gold-total svg { width: 26px; height: 26px; filter: drop-shadow(0 0 8px rgba(232, 194, 106, 0.5)); }
  .gold-total b { display: block; font-size: 1.3rem; color: var(--gold-hi); font-variant-numeric: tabular-nums; line-height: 1.1; }
  .gold-total span { font-size: 0.72rem; color: var(--muted); letter-spacing: 0.1em; text-transform: uppercase; }
  .totals { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 3px 12px; font-size: 0.84rem; color: var(--muted); }
  .totals b { color: #9fe3a8; font-weight: 600; font-variant-numeric: tabular-nums; }
  .muted { margin: 0; color: var(--faint); font-size: 0.85rem; align-self: center; }

  .error { margin: 0; padding: 10px 14px; border-radius: 10px; background: rgba(255, 93, 108, 0.1); border: 1px solid rgba(255, 93, 108, 0.35); color: #ffc2c8; }
  .actions { display: flex; gap: 8px; justify-content: flex-end; }
  .del { margin-right: auto; }
  .del:hover { color: #ffb3ba; background: rgba(255, 93, 108, 0.1); }

  /* ---------- picker */
  .picker { padding: 0; overflow: hidden; min-height: 70vh; min-width: 0; scroll-margin-top: 80px; }
  .tabs { display: flex; gap: 2px; padding: 8px 8px 0; border-bottom: 1px solid var(--line); background: rgba(0, 0, 0, 0.2); overflow-x: auto; scrollbar-width: none; }
  .tab {
    position: relative; display: inline-flex; align-items: center; gap: 8px;
    padding: 12px 18px; border: none; background: none; cursor: var(--cursor-pointer);
    font-family: var(--font-display); font-weight: 600; letter-spacing: 0.06em; color: var(--muted);
    border-radius: 10px 10px 0 0; transition: color 0.2s, background 0.2s;
  }
  .tab small { font-family: var(--font-body); font-size: 0.7rem; color: var(--faint); background: rgba(255, 255, 255, 0.05); padding: 1px 7px; border-radius: 99px; }
  .tab:hover { color: var(--text); }
  .tab.on { color: var(--gold-hi); background: rgba(232, 194, 106, 0.07); }
  .tab.on::after { content: ''; position: absolute; left: 14px; right: 14px; bottom: -1px; height: 2px; background: var(--gold); box-shadow: 0 0 12px var(--gold); border-radius: 2px; }

  .filters { display: flex; flex-wrap: wrap; gap: 10px; padding: 16px 18px 6px; align-items: center; }
  .search { position: relative; flex: 1 1 220px; }
  .search svg { position: absolute; left: 13px; top: 50%; width: 17px; height: 17px; transform: translateY(-50%); color: var(--muted); }
  .search input { padding-left: 40px; border-radius: 999px; }
  .seg { display: inline-flex; padding: 3px; border-radius: 999px; background: rgba(0, 0, 0, 0.35); border: 1px solid rgba(255, 255, 255, 0.06); }
  .seg button { padding: 6px 13px; border-radius: 999px; border: none; background: none; color: var(--muted); cursor: var(--cursor-pointer); font-size: 0.85rem; font-weight: 500; }
  .seg button:hover { color: var(--text); }
  .seg button.on { background: rgba(255, 255, 255, 0.1); color: var(--text); }
  .seg button.on.offensive { background: color-mix(in srgb, var(--offense) 25%, transparent); color: #ffd0c9; }
  .seg button.on.defensive { background: color-mix(in srgb, var(--defense) 25%, transparent); color: #d2edff; }
  .seg button.on.hybrid { background: color-mix(in srgb, var(--hybrid) 25%, transparent); color: #eadbff; }
  .seg button.on.signature { background: color-mix(in srgb, var(--gold) 25%, transparent); color: var(--gold-hi); }
  .tags { flex-basis: 100%; display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: thin; }
  .tag { flex: none; padding: 4px 11px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.07); background: none; color: var(--faint); font-size: 0.78rem; cursor: var(--cursor-pointer); }
  .tag:hover { color: var(--text); }
  .tag.on { color: var(--gold-hi); border-color: var(--gold); background: rgba(232, 194, 106, 0.1); }

  .grid { list-style: none; margin: 0; padding: 12px 18px 22px; display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 10px; }
  .none { grid-column: 1 / -1; text-align: center; padding: 50px 0; color: var(--muted); }
  .tile {
    position: relative; width: 100%; height: 100%;
    display: grid; justify-items: center; gap: 7px; align-content: start;
    padding: 14px 8px 10px; border-radius: 12px; cursor: var(--cursor-pointer);
    border: 1px solid transparent; background: rgba(255, 255, 255, 0.02);
    transition: background 0.15s, border-color 0.15s, transform 0.15s;
    text-align: center;
  }
  .tile:hover { background: rgba(255, 255, 255, 0.06); border-color: color-mix(in srgb, var(--c) 40%, transparent); transform: translateY(-2px); }
  .tile:active { transform: scale(0.97); }
  .tile.in { opacity: 0.4; }
  .tile.in:hover { opacity: 0.75; }
  .t-name { font-size: 0.8rem; line-height: 1.2; color: var(--text); font-weight: 500; }
  .t-cost { font-size: 0.72rem; color: var(--gold); font-variant-numeric: tabular-nums; }
  .tahoo-badge { transform: rotate(8deg); box-shadow: 0 0 12px rgba(232, 194, 106, 0.8); }
  .in-badge { position: absolute; top: 6px; right: 6px; font-size: 0.58rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #1b1405; background: var(--gold); border-radius: 4px; padding: 1px 4px; }

  dialog { max-width: min(440px, calc(100vw - 32px)); padding: 26px 26px 22px; color: var(--text); background: linear-gradient(180deg, #171828, #0e0f1a); }
  dialog::backdrop { background: rgba(3, 3, 8, 0.7); backdrop-filter: blur(4px); }
  dialog h3 { margin: 0 0 8px; font-size: 1.3rem; }
  dialog p { color: var(--muted); margin: 0 0 18px; }
  dialog b { color: var(--text); }
  .d-actions { display: flex; justify-content: flex-end; gap: 8px; }

  @media (max-width: 960px) {
    .forge { grid-template-columns: minmax(0, 1fr); }
    .build { position: static; }
    .picker { min-height: 0; }
  }
  @media (max-width: 460px) {
    .build { padding: 16px; }
    .altar { padding: 14px 12px; gap: 14px 12px; }
    .six { grid-template-columns: repeat(3, 58px); gap: 14px 10px; }
    .grid { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); padding: 10px 12px 18px; }
    .summary { grid-template-columns: 1fr; }
    .gold-total { border-right: none; padding-right: 0; }
  }
</style>
