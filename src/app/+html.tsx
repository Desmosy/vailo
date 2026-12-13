import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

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
        <meta property="og:image" content="/og.jpg?v=4" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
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
