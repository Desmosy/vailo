// Writes public/sitemap.xml and the Sitemap line of public/robots.txt before a
// web build (ADR 0003). Lists the public reading pages, published Articles, the
// Route page of every published Article about a Route (/treks/<slug>), and company
// pages when the database can be reached. Single treks stay out: they end when the
// trek happens. Drafts stay out. The site address comes from EXPO_PUBLIC_SITE_URL.
//
// Usage: node scripts/sitemap.mjs   (run by `npm run build:web`)

import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const site = (process.env.EXPO_PUBLIC_SITE_URL || 'https://synoh.app').replace(/\/$/, '');

const PAGES = ['/', '/treks', '/blog', '/guides', '/companies', '/about', '/safety', '/terms', '/privacy'];

// Each Article file is plain data. Read its slug, status and date from the source
// rather than importing TypeScript.
const dir = join(root, 'src/content/articles');
const articles = readdirSync(dir)
  .filter((f) => f.endsWith('.ts') && f !== 'index.ts' && f !== 'types.ts')
  .map((f) => {
    const src = readFileSync(join(dir, f), 'utf8');
    const field = (name) => new RegExp(`${name}: '([^']*)'`).exec(src)?.[1];
    return { slug: field('slug'), status: field('status'), updated: field('updated'), routeKey: field('routeKey'), file: f };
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

// Company pages, if the build can read the database. A failed read only leaves them out.
async function companySlugs() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  if (!url || !key) return [];
  try {
    const res = await fetch(`${url}/rest/v1/companies?select=slug&removed_at=is.null&order=slug`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    return (await res.json()).map((c) => c.slug).filter((s) => /^[a-z0-9-]+$/.test(s));
  } catch {
    return [];
  }
}
const companies = await companySlugs();

const urls = [
  ...PAGES.map((p) => `  <url><loc>${site}${p === '/' ? '/' : p}</loc></url>`),
  ...published.filter((a) => a.routeKey).map((a) => `  <url><loc>${site}/treks/${a.slug}</loc><lastmod>${a.updated}</lastmod></url>`),
  ...published.map((a) => `  <url><loc>${site}/blog/${a.slug}</loc><lastmod>${a.updated}</lastmod></url>`),
  ...companies.map((slug) => `  <url><loc>${site}/c/${slug}</loc></url>`),
];

writeFileSync(
  join(root, 'public/sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
);

writeFileSync(robotsPath, `${robots}\n\nSitemap: ${site}/sitemap.xml\n`);

console.log(`sitemap.xml: ${urls.length} pages (${published.length} of ${articles.length} articles published, ${companies.length} companies) at ${site}`);
