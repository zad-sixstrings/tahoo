// @ts-check
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import svelte from '@astrojs/svelte';

// https://astro.build/config
export default defineConfig({
  // Every page is rendered on request so saved builds always show up fresh.
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  integrations: [svelte()],
  // Listen on the whole local network (not just this machine).
  server: { host: true, port: 4321 },
  devToolbar: { enabled: false },
});
