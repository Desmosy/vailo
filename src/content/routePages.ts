/**
 * Route pages: one lasting page per Route that has a published Article, at
 * /treks/<article slug>. Search engines index these, not single treks, which end
 * when the trek happens. The text is built into the page; the open treks load in
 * the browser so they are always current. Listed in the sitemap by scripts/sitemap.mjs.
 */
import { visibleArticles, type Article } from '@/content/articles';
import { DIFFICULTY, region as regionOf, routeOf, type Route } from '@/lib/catalog';

export type RoutePage = { slug: string; route: Route; article: Article };

export function routePages(): RoutePage[] {
  return visibleArticles(false).flatMap((article) => {
    const route = routeOf(article.routeKey);
    return route ? [{ slug: article.slug, route, article }] : [];
  });
}

export const routePageBySlug = (slug: string) => routePages().find((p) => p.slug === slug);
export const routePageFor = (routeKey: string | null | undefined) => routePages().find((p) => p.route.key === routeKey);

const days = (r: Route) => (r.days === 1 ? 'a day' : `about ${r.days} days`);
const metres = (m: number) => `${m.toLocaleString('en-US')} m`;

/** The page's search title, e.g. "Mardi Himal trek: join a group or find a trekking partner". */
export const routeTitle = (r: Route) => `${r.name} ${r.days === 1 ? 'hike' : 'trek'}: join a group or find a trekking partner`;

export function routeDescription(r: Route) {
  return `Join a group going on ${r.name} in Nepal, or post your dates and find trekking partners. ${days(r)[0].toUpperCase()}${days(r).slice(1)}, up to ${metres(r.max_altitude_m)}, from ${r.start_point}.`;
}

/** Plain questions people search for, answered from the Route's checked facts. */
export function routeQuestions(r: Route): { q: string; a: string }[] {
  const name = r.name;
  return [
    {
      q: `How long is the ${name} ${r.days === 1 ? 'hike' : 'trek'}?`,
      a: `Usually ${days(r)}, starting from ${r.start_point}. The highest point is ${metres(r.max_altitude_m)}. It's rated ${DIFFICULTY[r.difficulty].label.toLowerCase()}: ${DIFFICULTY[r.difficulty].hint.toLowerCase()}.`,
    },
    { q: `Do I need a guide for ${name}?`, a: r.guide },
    { q: `What permits do I need for ${name}?`, a: `${r.permits.join(', ')}. Rules and fees change, so check before you go.` },
    {
      q: `How do I find people to trek ${name} with?`,
      a: `Ask to join a group already going on Synoh, or post your own dates and let others ask to join you. You see who is coming before you agree, and the host approves each person.`,
    },
    {
      q: `When is the best time to trek ${name}?`,
      a: `${regionOf(r.region).name} is usually at its best in spring (March to May) and autumn (late September to November). Winter brings snow higher up, and the monsoon (June to August) brings rain, leeches and cloud.`,
    },
  ];
}
