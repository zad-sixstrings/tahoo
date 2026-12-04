<script lang="ts">
  import type { Build } from '../lib/builds';
  import type { God, Item } from '../lib/game';
  import ItemIcon from './ItemIcon.svelte';
  import Tooltip from './Tooltip.svelte';
  import { hideTip } from './tooltip.svelte.ts';

  let {
    builds: initial,
    items,
    gods = {},
    showGod = false,
    highlight = '',
    roleIcons = {},
    aspects = {},
    emptyTitle = 'No builds yet',
    emptyText = '',
    emptyHref = '',
  }: {
    emptyTitle?: string;
    emptyText?: string;
    emptyHref?: string;
    builds: Build[];
    items: Record<string, Item>;
    gods?: Record<string, Pick<God, 'slug' | 'name' | 'icon'>>;
    showGod?: boolean;
    highlight?: string;
    roleIcons?: Record<string, string>;
    /** God slug → that god's Aspect as a pseudo item. */
    aspects?: Record<string, Item>;
  } = $props();

  let builds = $state(initial);
  let author = $state<string | null>(null);
  let pending = $state<Build | null>(null);
  let busy = $state(false);
  let error = $state('');
  let dialog: HTMLDialogElement | undefined = $state();

  const authors = $derived([...new Set(builds.map((b) => b.author).filter(Boolean))].sort());
  const shown = $derived(author ? builds.filter((b) => b.author === author) : builds);

  const get = (slug: string | null) => (slug ? items[slug] : null);
  const cost = (b: Build) =>
    [b.starter, ...b.items, b.relic, b.curio].reduce((sum, s) => sum + (get(s)?.totalCost || get(s)?.cost || 0), 0);

  const ago = (iso: string) => {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'just now';
    const table: [number, string][] = [[60, 'minute'], [3600, 'hour'], [86400, 'day'], [604800, 'week'], [2629800, 'month'], [31557600, 'year']];
    let unit = table[0];
    for (const t of table) if (s >= t[0]) unit = t;
    const n = Math.floor(s / unit[0]);
    return `${n} ${unit[1]}${n > 1 ? 's' : ''} ago`;
  };

  function askDelete(b: Build) {
    pending = b;
    error = '';
    dialog?.showModal();
  }

  async function confirmDelete() {
    if (!pending) return;
    busy = true;
    try {
      const res = await fetch(`/api/builds/${pending.id}`, {
        method: 'DELETE',
        // A JSON content type keeps Astro's CSRF check satisfied on plain-http LAN hosts.
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok && res.status !== 404) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? 'The build dodged the yeet. Try again?');
      }
      builds = builds.filter((b) => b.id !== pending!.id);
      dialog?.close();
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  async function duplicate(b: Build) {
    const { id, createdAt, updatedAt, ...rest } = b;
    const res = await fetch('/api/builds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...rest, name: `${b.name} (copy)`.slice(0, 60) }),
    });
    if (res.ok) {
      const copy = (await res.json()) as Build;
      window.location.href = `/build/${copy.id}/edit`;
    }
  }
</script>

<Tooltip />

{#if authors.length > 1}
  <div class="authors" role="group" aria-label="Filter by builder">
    <span>Made by</span>
    <button class:on={!author} onclick={() => (author = null)}>Everyone</button>
    {#each authors as a}
      <button class:on={author === a} onclick={() => (author = author === a ? null : a)}>{a}</button>
    {/each}
  </div>
{/if}

<ul class="list">
  {#each shown as b, i (b.id)}
    <li class="build panel" class:fresh={b.id === highlight} style:--d="{Math.min(i, 12) * 40}ms">
      <header>
        {#if showGod && gods[b.god]}
          <a class="god" href="/god/{b.god}">
            {#if gods[b.god].icon}<img src={gods[b.god].icon} alt="" />{/if}
          </a>
        {/if}
        <div class="title">
          {#if showGod && gods[b.god]}<a class="god-name" href="/god/{b.god}">{gods[b.god].name}</a>{/if}
          <h3>{b.name}</h3>
          <div class="meta">
            {#if b.role}
              <span class="chip">{#if roleIcons[b.role]}<img src={roleIcons[b.role]} alt="" />{/if}{b.role}</span>
            {/if}
            {#if b.author}<span class="by">by <b>{b.author}</b></span>{/if}
            {#if b.items.includes('rod-of-tahuti')}<span class="tahoo" title="Contains the Rod of Tahuti. Excellent taste.">Tahoo approved ✓</span>{/if}
            <span class="when" title={new Date(b.updatedAt).toLocaleString()}>{ago(b.updatedAt)}</span>
          </div>
        </div>
        <span class="gold" title="Total cost">
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="#e8c26a" stroke="#8a6420" /><circle cx="8" cy="8" r="3.5" fill="none" stroke="#8a6420" /></svg>
          {cost(b).toLocaleString()}
        </span>
      </header>

      <div class="row">
        <div class="group">
          <span class="lbl">Starter</span>
          <ItemIcon item={get(b.starter)} size={46} label="No starter" />
        </div>
        <div class="group main">
          <span class="lbl">Build path</span>
          <div class="items">
            {#each b.items as s, n}
              <span class="step">
                <ItemIcon item={get(s)} size={46} label="Empty item slot" />
                <i>{n + 1}</i>
              </span>
            {/each}
          </div>
        </div>
        <div class="group">
          <span class="lbl">Relic · Curio{#if b.aspect && aspects[b.god]} · <span class="asp">Aspect</span>{/if}</span>
          <div class="items">
            <ItemIcon item={get(b.relic)} size={46} label="No relic" />
            <ItemIcon item={get(b.curio)} size={46} label="No curio" />
            {#if b.aspect && aspects[b.god]}
              <span class="aspect-icon"><ItemIcon item={aspects[b.god]} size={46} label="Aspect" /></span>
            {/if}
          </div>
        </div>
      </div>

      {#if b.notes}<p class="notes">{b.notes}</p>{/if}

      <footer>
        <a class="btn btn-sm" href="/build/{b.id}/edit" onclick={hideTip}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>
          Edit
        </a>
        <button class="btn btn-sm btn-ghost" onclick={() => duplicate(b)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" fill="none" stroke="currentColor" stroke-width="1.8" /></svg>
          Duplicate
        </button>
        <button class="btn btn-sm btn-ghost del" onclick={() => askDelete(b)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>
          Delete
        </button>
      </footer>
    </li>
  {/each}
</ul>

{#if !builds.length}
  <div class="empty">
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 4 56 18v28L32 60 8 46V18Z" fill="none" stroke="currentColor" stroke-width="1.5" />
      <path d="M32 20v24M22 32h20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
    </svg>
    <h3 class="display">{emptyTitle}</h3>
    <p>{emptyText}</p>
    {#if emptyHref}<a class="btn btn-primary" href={emptyHref}>Cook the first build</a>{/if}
  </div>
{/if}

<dialog bind:this={dialog} class="panel" onclose={() => (pending = null)}>
  {#if pending}
    <h3 class="display">Yeet this build?</h3>
    <p>“<b>{pending.name}</b>” will be gone for everyone. No take-backsies.</p>
    {#if error}<p class="err">{error}</p>{/if}
    <div class="actions">
      <button class="btn btn-ghost" onclick={() => dialog?.close()} disabled={busy}>Nah, keep it</button>
      <button class="btn btn-danger" onclick={confirmDelete} disabled={busy}>{busy ? 'Yeeting…' : 'Yeet it'}</button>
    </div>
  {/if}
</dialog>

<style>
  .authors { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 18px; }
  .authors span { color: var(--faint); font-size: 0.8rem; letter-spacing: 0.15em; text-transform: uppercase; margin-right: 6px; }
  .authors button {
    padding: 6px 14px; border-radius: 999px; cursor: var(--cursor-pointer);
    border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.03); color: var(--muted);
  }
  .authors button.on { background: var(--gold); border-color: var(--gold); color: #1b1405; font-weight: 600; }

  .list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 560px), 1fr)); gap: 18px; }
  .build {
    padding: 18px 20px 14px;
    animation: rise 0.45s both;
    animation-delay: var(--d);
    transition: border-color 0.25s, transform 0.25s;
  }
  .build:hover { border-color: var(--line-strong); }
  .build.fresh { border-color: var(--gold); box-shadow: 0 0 0 4px rgba(232, 194, 106, 0.12), var(--shadow); }

  header { display: flex; gap: 14px; align-items: flex-start; margin-bottom: 14px; }
  .god img { width: 52px; height: 52px; border-radius: 12px; box-shadow: 0 0 0 1px var(--line-strong); }
  .title { flex: 1; min-width: 0; }
  .god-name { font-size: 0.72rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--gold); }
  h3 { margin: 0; font-family: var(--font-display); font-size: 1.22rem; letter-spacing: 0.03em; line-height: 1.25; overflow-wrap: anywhere; }
  .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 6px; font-size: 0.85rem; color: var(--muted); }
  .meta b { color: var(--text); font-weight: 600; }
  .when { color: var(--faint); }
  .tahoo {
    padding: 1px 9px; border-radius: 999px; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.04em;
    color: #1b1405; background: linear-gradient(180deg, #ffe7ab, #e8c26a 60%, #b98a35);
    transform: rotate(-3deg); box-shadow: 0 4px 14px -4px rgba(232, 194, 106, 0.7);
  }
  .gold { display: inline-flex; align-items: center; gap: 5px; font-weight: 700; color: var(--gold-hi); font-variant-numeric: tabular-nums; }
  .gold svg { width: 16px; height: 16px; }

  .row { display: flex; flex-wrap: wrap; gap: 14px 22px; align-items: flex-end; }
  .group { display: grid; gap: 8px; }
  .lbl { font-size: 0.66rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--faint); }
  .items { display: flex; gap: 8px; flex-wrap: wrap; }
  .step { position: relative; display: inline-flex; }
  .step i {
    position: absolute; left: 50%; bottom: -7px; transform: translateX(-50%);
    font: 700 0.6rem var(--font-body); font-style: normal; color: var(--muted);
    background: var(--panel-solid); border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 999px; padding: 0 5px; line-height: 1.4;
  }

  .notes {
    margin: 16px 0 0; padding: 10px 12px;
    border-left: 2px solid var(--gold-deep);
    background: rgba(232, 194, 106, 0.04);
    color: #cfc9da; font-size: 0.9rem; white-space: pre-wrap; overflow-wrap: anywhere;
    border-radius: 0 8px 8px 0;
  }
  footer { display: flex; gap: 6px; margin-top: 14px; padding-top: 12px; border-top: 1px solid rgba(255, 255, 255, 0.06); }
  .del { margin-left: auto; }
  .del:hover { color: #ffb3ba; background: rgba(255, 93, 108, 0.1); }

  .empty {
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 56px 20px;
    text-align: center;
    border: 1px dashed var(--line);
    border-radius: var(--radius);
    background: radial-gradient(400px 200px at 50% 0%, rgba(232, 194, 106, 0.07), transparent);
  }
  .empty svg { width: 56px; height: 56px; color: var(--gold); opacity: 0.7; margin-bottom: 6px; }
  .empty h3 { margin: 0; font-size: 1.3rem; }
  .empty p { margin: 0 0 14px; color: var(--muted); max-width: 40ch; }

  dialog {
    max-width: min(440px, calc(100vw - 32px));
    padding: 26px 26px 22px;
    color: var(--text);
    background: linear-gradient(180deg, #171828, #0e0f1a);
  }
  dialog::backdrop { background: rgba(3, 3, 8, 0.7); backdrop-filter: blur(4px); }
  dialog h3 { margin: 0 0 8px; font-size: 1.3rem; }
  dialog p { color: var(--muted); margin: 0 0 18px; }
  dialog b { color: var(--text); }
  .err { color: var(--danger) !important; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; }

  @media (max-width: 560px) {
    .build { padding: 16px 14px 12px; }
    .group.main { order: 3; flex-basis: 100%; }
    .group.main .items { gap: 6px; flex-wrap: nowrap; }
    .group.main :global(.icon) { --s: 42px !important; }
  }
  .asp { color: var(--aspect); }
  .aspect-icon { display: inline-flex; border-radius: 10px; box-shadow: 0 0 18px -6px var(--aspect); }
</style>
