// Writes public/sitemap.xml and the Sitemap line of public/robots.txt before a
// web build (ADR 0003). Lists the public reading pages and published Articles.
// Drafts stay out. The site address comes from EXPO_PUBLIC_SITE_URL.
//
// Usage: node scripts/sitemap.mjs   (run by `npm run build:web`)

import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
// No address yet: write no sitemap, so nothing points search engines at a domain we don't own.
const site = (process.env.EXPO_PUBLIC_SITE_URL || '').replace(/\/$/, '');

const PAGES = ['/', '/blog', '/guides', '/about', '/safety', '/terms', '/privacy'];

// Each Article file is plain data. Read its slug, status and date from the source
// rather than importing TypeScript.
const dir = join(root, 'src/content/articles');
const articles = readdirSync(dir)
  .filter((f) => f.endsWith('.ts') && f !== 'index.ts' && f !== 'types.ts')
  .map((f) => {
    const src = readFileSync(join(dir, f), 'utf8');
    const field = (name) => new RegExp(`${name}: '([^']*)'`).exec(src)?.[1];
    return { slug: field('slug'), status: field('status'), updated: field('updated'), file: f };
  });

for (const a of articles) {
  if (!a.slug || !a.status || !a.updated) throw new Error(`${a.file}: slug, status and updated must be plain strings.`);
}

const robotsPath = join(root, 'public/robots.txt');
const robots = readFileSync(robotsPath, 'utf8').replace(/\n?Sitemap: .*\n?/g, '\n').trimEnd();

if (!site) {
  rmSync(join(root, 'public/sitemap.xml'), { force: true });
  writeFileSync(robotsPath, `${robots}\n`);
  console.log('sitemap.xml: skipped. Set EXPO_PUBLIC_SITE_URL to the site address to write it.');
  process.exit(0);
}

const published = articles.filter((a) => a.status === 'published');
const urls = [
  ...PAGES.map((p) => `  <url><loc>${site}${p === '/' ? '/' : p}</loc></url>`),
  ...published.map((a) => `  <url><loc>${site}/blog/${a.slug}</loc><lastmod>${a.updated}</lastmod></url>`),
];

writeFileSync(
  join(root, 'public/sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
);

writeFileSync(robotsPath, `${robots}\n\nSitemap: ${site}/sitemap.xml\n`);

console.log(`sitemap.xml: ${urls.length} pages (${published.length} of ${articles.length} articles published) at ${site}`);
