// The page a shared Pixil link shows when the app didn't open it (no Pixil installed yet, or opened inside
// Instagram/TikTok's own browser): the picture, one line, "Open in Pixil" and the store for this phone.
// With Pixil installed, iOS/Android open the app before this page is ever asked for
// (apple-app-site-association / assetlinks.json claim /game/* and /u/*).
export const API_URL = 'https://gametok-backend-267787411422.europe-west2.run.app';
export const APP_STORE = 'https://apps.apple.com/app/id6757498584';
export const PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.vogeza';

export function escapeHtml(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function platformOf(request) {
  const ua = request.headers.get('user-agent') || '';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua))) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

/**
 * @param {Request} request
 * @param {{ title: string, line: string, image: string, imageRound?: boolean, pageUrl: string,
 *           appUrl: string, previewTitle: string, previewText: string, openLabel?: string }} o
 */
export function getAppPage(request, o) {
  const platform = platformOf(request);
  const storeBtn = (href, label) => `<a class="btn store" href="${href}">${label}</a>`;
  const stores = platform === 'ios' ? storeBtn(APP_STORE, 'Get Pixil on the App Store')
    : platform === 'android' ? storeBtn(PLAY_STORE, 'Get Pixil on Google Play')
    : storeBtn(APP_STORE, 'App Store') + storeBtn(PLAY_STORE, 'Google Play');
  // the app if it's installed, else the store. Android: an intent link with the store as its fallback.
  // iOS: a gametok:// link without the app shows Safari's "address is invalid", so use gametok.co/open,
  // which the app claims; without the app it lands on /open (functions/open.js) -> the App Store.
  const appPath = o.appUrl.replace(/^gametok:\/\//, '');
  const openHref = platform === 'android'
    ? `intent://${appPath}#Intent;scheme=gametok;package=com.vogeza;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE)};end`
    : 'https://gametok.co/open';
  const open = platform === 'desktop' ? '' : `<a class="btn open" href="${escapeHtml(openHref)}">${escapeHtml(o.openLabel || 'Open in Pixil')}</a>`;
  const e = escapeHtml;
  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${e(o.previewTitle)}</title>
<meta name="description" content="${e(o.previewText)}">
<link rel="canonical" href="${e(o.pageUrl)}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/about/icon.png">
<meta name="apple-itunes-app" content="app-id=6757498584, app-argument=${e(o.pageUrl)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Pixil">
<meta property="og:title" content="${e(o.previewTitle)}">
<meta property="og:description" content="${e(o.previewText)}">
<meta property="og:image" content="${e(o.image)}">
<meta property="og:url" content="${e(o.pageUrl)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${e(o.previewTitle)}">
<meta name="twitter:description" content="${e(o.previewText)}">
<meta name="twitter:image" content="${e(o.image)}">
<style>
  *{box-sizing:border-box;margin:0}
  html,body{height:100%}
  body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#fff;
    background:radial-gradient(120% 80% at 50% 0%,#0f3a2a 0%,#071a13 55%,#030a07 100%);
    display:flex;flex-direction:column;align-items:center;justify-content:center;
    padding:max(24px,env(safe-area-inset-top)) 22px max(28px,env(safe-area-inset-bottom))}
  .card{width:100%;max-width:420px;display:flex;flex-direction:column;align-items:center;text-align:center}
  .brand{color:#fff;text-decoration:none;display:flex;align-items:center;gap:10px;font-weight:800;font-size:22px;letter-spacing:.2px;margin-bottom:28px}
  .brand img{width:34px;height:34px;border-radius:9px}
  .art{width:100%;aspect-ratio:16/10;border-radius:22px;object-fit:cover;background:#0b241a;
    box-shadow:0 18px 50px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.06)}
  .art.round{width:148px;height:148px;aspect-ratio:auto;border-radius:50%}
  h1{font-size:30px;line-height:1.1;font-weight:850;margin:22px 0 8px}
  p{font-size:17px;line-height:1.4;color:rgba(255,255,255,.72);margin-bottom:28px}
  .btn{display:block;width:100%;padding:17px 20px;border-radius:16px;font-size:18px;font-weight:800;
    text-decoration:none;text-align:center;margin-bottom:12px}
  .open{background:linear-gradient(90deg,#0a6b4c,#0e8a62);color:#fff}
  .store{background:rgba(255,255,255,.1);color:#fff;border:1px solid rgba(255,255,255,.16)}
  .open + .store{background:transparent}
  .desk{display:flex;gap:12px;width:100%}
  .desk .btn{flex:1}
</style>
</head>
<body>
<main class="card">
  <a class="brand" href="/"><img src="/about/icon.png" alt="">Pixil</a>
  <img class="art${o.imageRound ? ' round' : ''}" src="${e(o.image)}" alt="">
  <h1>${e(o.title)}</h1>
  <p>${e(o.line)}</p>
  ${open}
  ${platform === 'desktop' ? `<div class="desk">${stores}</div>` : stores}
</main>
${platform === 'desktop' ? '' : `<script>
  // a phone never stays here: straight to the app (Android opens it, else the Play Store) or the App Store.
  // (With the app installed, the link opens the app before this page loads.) If the browser blocks it, the buttons stay.
  location.replace(${JSON.stringify(platform === 'android' ? openHref : APP_STORE)});
</script>`}
</body>
</html>`, { headers: { 'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'public, max-age=300', Vary: 'User-Agent' } });
}
