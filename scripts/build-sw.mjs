#!/usr/bin/env node
/**
 * Genere dist/sw.js apres le build Vite.
 *
 * Le service worker precache le jeu complet (HTML mono-fichier, manifeste,
 * icones, polices, audio), avec un nom de cache derive du contenu du build.
 * Une nouvelle version installe donc un nouveau cache sans ecraser l'ancien,
 * puis purge les caches du meme jeu a l'activation.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

const SW_TEMPLATE = `/* Service worker genere par scripts/build-sw.mjs. Ne pas modifier a la main. */
const CACHE_PREFIX = '__CACHE_PREFIX__';
const CACHE_NAME = '__CACHE_NAME__';
const PRECACHE = __PRECACHE__;

const scopeUrl = (path) => new URL(path, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(PRECACHE.map((path) => scopeUrl(path)));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scope.pathname)) return;
  if (url.pathname === scope.pathname + 'sw.js') return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        const cache = await caches.open(CACHE_NAME);
        const fallback = await cache.match(scopeUrl('index.html'), { ignoreSearch: true, ignoreVary: true });
        return fallback || new Response('Hors ligne', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      return new Response('Hors ligne', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
  })());
});
`;

export function listPrecacheFiles(dist) {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) files.push(path);
    }
  };
  walk(dist);
  return files
    .map((path) => relative(dist, path).split(sep).join('/'))
    .filter((rel) => rel !== 'sw.js' && !/^og-image\./i.test(rel) && !rel.endsWith('.map'))
    .sort();
}

export function buildServiceWorker({ dist, name }) {
  if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/index.html absent : lancer vite build avant');
  const files = listPrecacheFiles(dist);
  if (!files.includes('manifest.webmanifest')) throw new Error('dist/manifest.webmanifest absent');
  if (!files.some((rel) => rel.startsWith('icons/icon-192.png'))) throw new Error('icone PWA 192 absente');
  const hash = createHash('sha256');
  for (const rel of files) {
    hash.update(rel);
    hash.update('\0');
    hash.update(readFileSync(join(dist, rel)));
    hash.update('\0');
  }
  const cacheName = `${name}-${hash.digest('hex').slice(0, 12)}`;
  const worker = SW_TEMPLATE
    .replace('__CACHE_PREFIX__', `${name}-`)
    .replace('__CACHE_NAME__', cacheName)
    .replace('__PRECACHE__', JSON.stringify(files, null, 2));
  return { worker, cacheName, files };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const dist = join(ROOT, 'dist');
  const { worker, cacheName, files } = buildServiceWorker({ dist, name: pkg.name });
  writeFileSync(join(dist, 'sw.js'), worker, 'utf8');
  console.log(`sw.js : ${cacheName}, ${files.length} fichier(s) precache(s)`);
}
