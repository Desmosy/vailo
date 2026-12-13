/**
 * An Article: a public piece of writing by the Synoh team, written for people
 * searching the web (see GLOSSARY.md). Each one is a file in this folder, so
 * publishing one is a commit and a new web build (ADR 0003).
 *
 * The body is Markdown: `## ` headings, `- ` lists, paragraphs, **bold** and
 * [links](/path). Wrap a fact that someone must check before publishing in
 * `{{check: ...}}`; drafts show these highlighted.
 */
export type Article = {
  /** The address: /blog/<slug>. Lowercase words joined by hyphens. */
  slug: string;
  title: string;
  /** One or two sentences for search results and link previews. */
  description: string;
  /** A Route from src/lib/catalog.ts. The page then shows its facts and its open Events. */
  routeKey?: string;
  /** Drafts are only shown in development, and stay out of the sitemap. */
  status: 'draft' | 'published';
  /** The day the facts were last checked, as YYYY-MM-DD. */
  updated: string;
  body: string;
};
