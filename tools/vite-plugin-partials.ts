import type { Plugin } from 'vite';
import { navHTML } from '../src/catalog.ts';
import type { GameId } from '../src/core/save/schema.ts';

/**
 * Two build-time jobs, so neither costs runtime JS:
 *
 * 1. Replaces `<!--@nav-->` / `<!--@nav id="arrow-exit"-->` with the shared nav.
 *    Build time rather than runtime means the nav is in the served HTML and
 *    never pops in after hydration.
 * 2. Injects the PWA manifest, icon and service-worker registration into every
 *    page, so adding a page can't accidentally omit them.
 */
export function partials(): Plugin {
  const NAV = /<!--@nav(?:\s+id="([a-z-]+)")?\s*-->/g;

  return {
    name: 'arcade-partials',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return {
          html: html.replace(NAV, (_match, id?: string) => navHTML(id as GameId | undefined)),
          tags: [
            {
              tag: 'link',
              attrs: { rel: 'manifest', href: '/manifest.webmanifest' },
              injectTo: 'head' as const,
            },
            {
              tag: 'link',
              attrs: { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' },
              injectTo: 'head' as const,
            },
            {
              tag: 'link',
              attrs: { rel: 'apple-touch-icon', href: '/icon.svg' },
              injectTo: 'head' as const,
            },
            {
              tag: 'script',
              // Registered after load so it never competes with the page's own
              // chunks for bandwidth on a first visit.
              children:
                "if('serviceWorker' in navigator&&location.protocol==='https:')" +
                "window.addEventListener('load',function(){" +
                "navigator.serviceWorker.register('/sw.js').catch(function(){})});",
              injectTo: 'body' as const,
            },
          ],
        };
      },
    },
  };
}
