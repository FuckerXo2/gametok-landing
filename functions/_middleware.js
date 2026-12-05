// Cloudflare Pages middleware: the site lives at pixil.fun.
// - www.pixil.fun and *.pages.dev go to pixil.fun.
// - gametok.co / www.gametok.co PAGE visits go to the same path on pixil.fun (old shared links keep working).
//   What games and the app load in the background stays on gametok.co: bridge.js and its sign-in pages keep
//   their gametok.co storage (moving them would sign web players out), and scripts, frames and fetches are
//   never redirected, only a top-level page view is.
const HOME = 'pixil.fun';
const STAY_ON_GAMETOK = [
  '/bridge.js', '/cloud-save.js', '/session-bridge.html', '/auth-bridge.html',
  '/apple-app-site-association', '/.well-known/', '/app-assets/', '/web-games/', '/api/', '/skill.md',
];

function isPageView(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const dest = request.headers.get('sec-fetch-dest');
  if (dest) return dest === 'document';               // browsers say what they're loading
  return (request.headers.get('accept') || '').includes('text/html');   // link-preview bots, curl -H
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const host = url.hostname;
  // Apple and Google check these files on every host the app claims and never follow a redirect
  const linkFile = url.pathname === '/apple-app-site-association' || url.pathname.startsWith('/.well-known/');
  if ((host === 'www.pixil.fun' || host.endsWith('.pages.dev')) && !linkFile) {
    url.hostname = HOME;
    return Response.redirect(url.toString(), 301);
  }
  if (host === 'gametok.co' || host === 'www.gametok.co') {
    // Pages serves /x.html at /x too (and 308s to it), so both spellings stay
    const path = url.pathname.replace(/\.html$/, '');
    const stays = STAY_ON_GAMETOK.some((p) => url.pathname === p || path === p.replace(/\.html$/, '') || (p.endsWith('/') && url.pathname.startsWith(p)));
    if (!stays && isPageView(context.request)) {
      url.hostname = HOME;
      return Response.redirect(url.toString(), 301);
    }
    if (host === 'www.gametok.co') {
      url.hostname = 'gametok.co';
      return Response.redirect(url.toString(), 301);
    }
  }
  return context.next();
}
