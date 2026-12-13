import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

const NIGHT = `try {
  var a = localStorage.getItem('vailo.appearance');
  var d = a === 'dark' || (a !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = d ? 'dark' : 'light';
  if (d) document.querySelector('meta[name="theme-color"]').setAttribute('content', '#1A1C1E');
} catch (e) {}`;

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
        <meta name="color-scheme" content="light dark" />
        {/* Dark mode before the app loads: the saved choice (src/lib/appearance.tsx) or the
            system setting picks the page colour, so a dark phone never flashes white. */}
        <script dangerouslySetInnerHTML={{ __html: NIGHT }} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Synoh" />
        <meta property="og:image" content="/og.jpg" />
        <meta property="og:image:width" content="960" />
        <meta property="og:image:height" content="504" />
        <meta name="twitter:card" content="summary_large_image" />
        <ScrollViewStyleReset />
        {/* The built page is the phone layout. On a wide screen, wait for the app to lay itself
            out before showing it, so the phone layout does not flash first. */}
        <style dangerouslySetInnerHTML={{ __html: '@media (min-width:900px){html:not(.ready) body{visibility:hidden}}' }} />
        {/* The built page is light. A dark page stays hidden until the app has redrawn it dark. */}
        <style dangerouslySetInnerHTML={{ __html: "html[data-theme='dark']:not(.themed) body{visibility:hidden}" }} />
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
