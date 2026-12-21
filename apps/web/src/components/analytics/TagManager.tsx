import TagManagerFallback from "./TagManagerFallback";

/**
 * Google Tag Manager, both parts of Google's snippet. The container comes from the web env GTM_ID, read at run time;
 * nothing is rendered without it or on a site that may not be indexed (IP / localhost), so tests stay out of the statistics.
 */
export function tagManagerId(enabled: boolean): string | null {
  const id = (process.env.GTM_ID ?? "").trim();
  return enabled && /^GTM-[A-Z0-9]+$/.test(id) ? id : null;
}

const snippet = (id: string) => `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${id}');`;

/** Goes as high in <head> as possible. */
export function TagManagerScript({ id }: { id: string }) {
  return <script id="gtm" dangerouslySetInnerHTML={{ __html: snippet(id) }} />;
}

/** Goes right after the opening <body>. */
export function TagManagerBody({ id }: { id: string }) {
  return <>
    <noscript dangerouslySetInnerHTML={{ __html: `<iframe src="https://www.googletagmanager.com/ns.html?id=${id}" height="0" width="0" style="display:none;visibility:hidden"></iframe>` }} />
    <TagManagerFallback code={snippet(id)} />
  </>;
}
