import type { Article } from './types';

import { article as annapurnaBaseCamp } from './annapurna-base-camp';
import { article as annapurnaCircuit } from './annapurna-circuit';
import { article as everestBaseCamp } from './everest-base-camp';
import { article as gokyoLakes } from './gokyo-lakes';
import { article as langtangValley } from './langtang-valley';
import { article as manasluCircuit } from './manaslu-circuit';
import { article as mardiHimal } from './mardi-himal';
import { article as nepalTrekkingPermits } from './nepal-trekking-permits';
import { article as poonHill } from './poon-hill';
import { article as shivapuriDayHike } from './shivapuri-day-hike';

export type { Article } from './types';

/** Every Article, drafts included. Add a new one here after writing its file. */
export const ALL_ARTICLES: Article[] = [
  everestBaseCamp,
  gokyoLakes,
  annapurnaBaseCamp,
  annapurnaCircuit,
  poonHill,
  mardiHimal,
  langtangValley,
  manasluCircuit,
  shivapuriDayHike,
  nepalTrekkingPermits,
];

/** What a reader can open: published Articles, plus drafts while developing. */
export function visibleArticles(includeDrafts: boolean): Article[] {
  return ALL_ARTICLES.filter((a) => a.status === 'published' || includeDrafts);
}

export function articleBySlug(slug: string, includeDrafts: boolean): Article | undefined {
  return visibleArticles(includeDrafts).find((a) => a.slug === slug);
}
