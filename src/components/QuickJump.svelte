<script lang="ts">
  type Lite = { slug: string; name: string; icon: string | null; n: number };
  let { gods }: { gods: Lite[] } = $props();

  let query = $state('');
  let open = $state(false);
  let active = $state(0);
  let input: HTMLInputElement | undefined = $state();

  const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

  const results = $derived.by(() => {
    const q = norm(query.trim());
    if (!q) return [];
    return gods
      .filter((g) => norm(g.name).includes(q))
      .sort((a, b) => Number(norm(b.name).startsWith(q)) - Number(norm(a.name).startsWith(q)) || b.n - a.n)
      .slice(0, 7);
  });

  $effect(() => {
    query;
    active = 0;
  });

  function go(slug: string) {
    location.href = `/god/${slug}`;
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, results.length - 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); go(results[active].slug); }
    else if (e.key === 'Escape') { query = ''; input?.blur(); }
  }

  function onWindowKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) && !t.isContentEditable) {
      e.preventDefault();
      input?.focus();
    }
  }
</script>

<svelte:window onkeydown={onWindowKey} />

<div class="jump" class:open={open && results.length > 0}>
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2" /><path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
  <input
    bind:this={input}
    bind:value={query}
    onkeydown={onKey}
    onfocus={() => (open = true)}
    onblur={() => setTimeout(() => (open = false), 120)}
    type="search"
    placeholder="Jump to god…"
    aria-label="Jump to god"
    autocomplete="off"
    enterkeyhint="go"
  />
  <kbd>/</kbd>
  {#if open && results.length}
    <ul role="listbox">
      {#each results as g, i (g.slug)}
        <li role="option" aria-selected={i === active}>
          <a href="/god/{g.slug}" class:active={i === active} onpointerenter={() => (active = i)}>
            {#if g.icon}<img src={g.icon} alt="" />{/if}
            <span>{g.name}</span>
            {#if g.n}<em>{g.n}</em>{/if}
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .jump { position: relative; width: 230px; }
  svg { position: absolute; left: 12px; top: 50%; width: 16px; height: 16px; transform: translateY(-50%); color: var(--muted); pointer-events: none; }
  input {
    width: 100%;
    height: 38px;
    padding: 0 34px 0 36px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.04);
    color: var(--text);
    font: inherit;
    font-size: 0.9rem;
    outline: none;
    transition: border-color 0.2s, background 0.2s, box-shadow 0.2s;
  }
  input::-webkit-search-cancel-button { display: none; }
  input:focus { border-color: var(--gold); background: rgba(0, 0, 0, 0.5); box-shadow: 0 0 0 3px rgba(232, 194, 106, 0.15); }
  kbd {
    position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
    font: 600 0.7rem var(--font-body); color: var(--faint);
    border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 6px; padding: 0 6px;
  }
  ul {
    position: absolute; top: calc(100% + 6px); left: 0; right: 0;
    list-style: none; margin: 0; padding: 6px;
    background: rgba(12, 13, 22, 0.97);
    border: 1px solid var(--line-strong);
    border-radius: 14px;
    box-shadow: 0 24px 50px -16px #000;
    backdrop-filter: blur(16px);
    animation: rise 0.18s both;
  }
  a { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 9px; color: var(--text); }
  a.active { background: rgba(232, 194, 106, 0.12); color: var(--gold-hi); }
  img { width: 30px; height: 30px; border-radius: 8px; }
  span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  em {
    font-style: normal; font-size: 0.72rem; font-weight: 700; color: #1b1405;
    background: var(--gold); border-radius: 999px; padding: 1px 7px;
  }
  @media (max-width: 640px) {
    .jump { width: 100%; }
    kbd { display: none; }
  }
</style>
