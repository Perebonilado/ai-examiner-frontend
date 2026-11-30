import React, { FC, PropsWithChildren } from "react";

import Head from "next/head";
import { useRouter } from "next/router";

/** The public address of the site: canonical links, share links and the sitemap all use it. */
export const SITE_URL = "https://aiexaminer.app";
export const SITE_NAME = "AI Examiner";

const DEFAULT_TITLE = "AI Examiner: Practice tests & Easy Read from your notes";
export const DEFAULT_DESCRIPTION =
  "Upload your lecture notes, slides or textbooks and get practice tests (MCQs, true-false, flashcards, case studies, essays, viva) and Easy Read pages.";

/** The picture shown when a link to the site is shared (1200 x 630, public/og-image.jpg). */
const SHARE_IMAGE = {
  url: `${SITE_URL}/og-image.jpg`,
  width: "1200",
  height: "630",
  type: "image/jpeg",
  alt: "AI Examiner: turn your study materials into practice tests and easy reads",
};

interface Props {
  /** The page's name, shown as "Title · AI Examiner". Leave out on the home page. */
  title?: string;
  /** What search results and link previews say about the page. */
  description?: string;
  /** Keep the page out of search results (sign-in flows, payment and email screens). */
  noindex?: boolean;
}

/**
 * Everything in a page's <head>: title, description, the tags that make shared links show a card
 * (Open Graph and Twitter), the canonical address, app icons and analytics. Pages can add or
 * override tags by passing them as children (tags with the same key are replaced).
 */
const AppHead: FC<PropsWithChildren<Props>> = ({ title, description, noindex, children }) => {
  const { asPath } = useRouter();
  const fullTitle = title ? `${title} · ${SITE_NAME}` : DEFAULT_TITLE;
  const summary = description ?? DEFAULT_DESCRIPTION;
  // The address without its query or #section, so every variant points to one page.
  const path = (asPath || "/").split(/[?#]/)[0] || "/";
  const url = `${SITE_URL}${path === "/" ? "/" : path.replace(/\/+$/, "")}`;

  return (
    <Head>
      {/* Zoom stays allowed (WCAG 1.4.4). Text fields are 16px on phones so iOS doesn't zoom on focus. */}
      <meta
        key="viewport"
        name="viewport"
        content="width=device-width, initial-scale=1, viewport-fit=cover"
      />

      <title key="title">{fullTitle}</title>
      <meta key="description" name="description" content={summary} />
      {noindex ? (
        <meta key="robots" name="robots" content="noindex" />
      ) : (
        <link key="canonical" rel="canonical" href={url} />
      )}

      {/* Shared links (WhatsApp, Facebook, LinkedIn, Slack, iMessage...) */}
      <meta key="og:type" property="og:type" content="website" />
      <meta key="og:site_name" property="og:site_name" content={SITE_NAME} />
      <meta key="og:locale" property="og:locale" content="en_US" />
      <meta key="og:title" property="og:title" content={fullTitle} />
      <meta key="og:description" property="og:description" content={summary} />
      <meta key="og:url" property="og:url" content={url} />
      <meta key="og:image" property="og:image" content={SHARE_IMAGE.url} />
      <meta key="og:image:secure_url" property="og:image:secure_url" content={SHARE_IMAGE.url} />
      <meta key="og:image:type" property="og:image:type" content={SHARE_IMAGE.type} />
      <meta key="og:image:width" property="og:image:width" content={SHARE_IMAGE.width} />
      <meta key="og:image:height" property="og:image:height" content={SHARE_IMAGE.height} />
      <meta key="og:image:alt" property="og:image:alt" content={SHARE_IMAGE.alt} />

      {/* X (Twitter) */}
      <meta key="twitter:card" name="twitter:card" content="summary_large_image" />
      <meta key="twitter:title" name="twitter:title" content={fullTitle} />
      <meta key="twitter:description" name="twitter:description" content={summary} />
      <meta key="twitter:image" name="twitter:image" content={SHARE_IMAGE.url} />
      <meta key="twitter:image:alt" name="twitter:image:alt" content={SHARE_IMAGE.alt} />

      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-status-bar-style" content="default" />
      <meta
        name="apple-mobile-web-app-title"
        content="Generate questions from your study documents"
      />
      <meta name="format-detection" content="telephone=no" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="msapplication-TileColor" content="#2B5797" />
      <meta name="msapplication-tap-highlight" content="no" />
      <meta name="theme-color" content="#360B58" />

      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      <link rel="manifest" href="/manifest.json" />
      <link rel="shortcut icon" href="/favicon.ico" />

      <script
        async
        src="https://www.googletagmanager.com/gtag/js?id=G-8F87VFDMSQ"
      ></script>
      <script>
        {`
          window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());

  gtag('config', 'G-8F87VFDMSQ');
          `}
      </script>

      <script>
        {`
          (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-WXV3SGHG');`}
      </script>
      <script>
        {
        `
         (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-M5DRN2FJ');
          `
        }
      </script>

      {children}
    </Head>
  );
};

export default AppHead;
