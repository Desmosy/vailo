import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/** Tells search engines the site's name and the other ways people type it,
 *  so a search for any of them finds synoh.app. */
const SITE_DATA = JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': 'https://synoh.app/#website',
      name: 'Synoh',
      alternateName: ['synoh.app', 'Synoh App', 'synohdotapp'],
      url: 'https://synoh.app/',
      publisher: { '@id': 'https://synoh.app/#organization' },
    },
    {
      '@type': 'Organization',
      '@id': 'https://synoh.app/#organization',
      name: 'Synoh',
      alternateName: ['synoh.app', 'synohdotapp'],
      url: 'https://synoh.app/',
      logo: 'https://synoh.app/icon.png',
      sameAs: ['https://www.instagram.com/synoh.app/'],
      description: 'Find people to hike and trek with in Nepal.',
    },
  ],
});

/**
 * The HTML around every page of the static web build (ADR 0003). Runs only in
 * Node at build time. Page titles and descriptions come from each route's
 * generateMetadata(); what is here is shared by every page.
 */
export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        {/* viewport-fit=cover lets the page run under the notch (safe-area insets pad it back);
            interactive-widget makes the Android keyboard shrink the page so the chat box stays in view.
            Zoom is left on: pinch to zoom is an accessibility need. */}
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"
        />
        <meta name="theme-color" content="#ffffff" />
        <meta name="color-scheme" content="light" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Synoh" />
        <meta property="og:image" content="/og.jpg?v=5" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="application-name" content="Synoh" />
        <meta name="apple-mobile-web-app-title" content="Synoh" />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: SITE_DATA }} />
        <ScrollViewStyleReset />
        {/* The built page is the phone layout. On a wide screen, wait for the app to lay itself
            out before showing it, so the phone layout does not flash first. */}
        <style dangerouslySetInnerHTML={{ __html: '@media (min-width:900px){html:not(.ready) body{visibility:hidden}}' }} />
        <noscript>
          <style dangerouslySetInnerHTML={{ __html: 'body{visibility:visible!important}' }} />
        </noscript>
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        <noscript>Synoh needs JavaScript turned on to run.</noscript>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
