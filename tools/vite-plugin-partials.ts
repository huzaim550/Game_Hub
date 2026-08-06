import type { Plugin } from 'vite';
import { navHTML } from '../src/catalog.ts';
import type { GameId } from '../src/core/save/schema.ts';

/**
 * Replaces `<!--@nav-->` / `<!--@nav id="arrow-exit"-->` in every HTML entry
 * with the shared nav, at build time.
 *
 * Build time rather than runtime so it costs zero JS and the nav is present in
 * the served HTML — a runtime-injected nav would pop in after hydration and
 * shift the page.
 */
export function partials(): Plugin {
  const NAV = /<!--@nav(?:\s+id="([a-z-]+)")?\s*-->/g;

  return {
    name: 'arcade-partials',
    // Run before other index transforms so the injected markup is still
    // processed normally (asset URLs inside it get rewritten).
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace(NAV, (_match, id?: string) =>
          navHTML(id as GameId | undefined),
        );
      },
    },
  };
}
