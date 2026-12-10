# The website is built as static HTML so search engines can read it

Articles, Route pages and the Guide directory exist to bring people in from web search. With Expo Router's `"single"` web output, every URL served the same empty shell, and a search engine had to run the JavaScript to see any words. So the web build uses `"static"` output: each page is rendered to its own HTML file at build time. Only public, slow-changing pages are rendered in full at build time: Articles, Route pages and the directory. Treks, profiles, chat and everything behind sign-in still load their data in the browser, as before.

## Considered options

- **Keep `"single"` and rely on Google running JavaScript.** It costs nothing, but indexing is slower and less reliable, and link previews on other sites would see nothing.
- **`"server"` output (rendering on every request).** Trek pages would be fresh for search engines, but it needs a server running for every page view, and treks change too often for that to be worth it at launch.

## Consequences

- No screen may touch `window`, `document` or `localStorage` while it renders. Browser-only code runs in effects or behind a platform check.
- Dynamic routes such as `/blog/[slug]` need their list of pages at build time (`generateStaticParams`). Publishing an Article means a new web build.
- `public/index.html` no longer serves every route, so the host's rewrites for deep links need checking after the switch.
