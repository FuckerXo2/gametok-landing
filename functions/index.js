// pixil.fun/ on a phone: the "get the app" gate (big PIXIL, the app icon, Continue in App / Continue in browser).
// Computers, and phones that chose "Continue in browser" (pixil_web cookie), get the normal site.
import { API_URL, APP_STORE, PLAY_STORE, escapeHtml as e } from '../functions-lib/get-app.js';

export async function onRequest(context) {
  const req = context.request;
  const ua = req.headers.get('user-agent') || '';
  const ios = /iPhone|iPad|iPod/i.test(ua), android = /Android/i.test(ua);
  const chose = /(?:^|;\s*)pixil_web=1/.test(req.headers.get('cookie') || '');
  if ((!ios && !android) || req.method !== 'GET') return context.next();
  if (chose) return mobileHome(ios);

  // the app if it's installed, else the store (Android: one intent link; iOS: try the app, then the store)
  const open = android
    ? `intent://open#Intent;scheme=gametok;package=com.vogeza;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE)};end`
    : 'https://gametok.co/open';   // claimed by the app (gametok.co is in every installed build); else -> /open -> store
  const device = ios ? 'iPhone' : 'phone';
  const os = ios ? 'iOS' : 'Android';
  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Pixil — get the app</title>
<meta name="description" content="All our games in one app. Free.">
<meta name="theme-color" content="#08060f">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/about/icon.png">
<meta name="apple-itunes-app" content="app-id=6757498584">
<meta property="og:title" content="Pixil">
<meta property="og:description" content="All our games in one app. Free.">
<meta property="og:image" content="https://pixil.fun/about/icon.png">
<link rel="preload" as="image" href="/app-gate-bg.jpg">
<style>
  *{box-sizing:border-box;margin:0}
  html,body{height:100%;background:#08060f}
  body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",Roboto,sans-serif;color:#fff;overflow:hidden}
  .bg{position:fixed;inset:0;background:url(/app-gate-bg.jpg) 50% 45%/cover no-repeat}
  .bg::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,6,15,.55) 0%,rgba(8,6,15,.25) 35%,rgba(8,6,15,.35) 62%,rgba(8,6,15,.92) 100%)}
  main{position:relative;height:100%;display:flex;flex-direction:column;align-items:center;text-align:center;
    padding:calc(env(safe-area-inset-top) + 9vh) 26px calc(env(safe-area-inset-bottom) + 34px)}
  h1{font-size:clamp(56px,17vw,84px);font-weight:900;letter-spacing:2px;line-height:1;text-shadow:0 6px 30px rgba(0,0,0,.5)}
  .sub{margin-top:18px;font-size:18px;line-height:1.4;opacity:.92;max-width:330px;text-shadow:0 2px 12px rgba(0,0,0,.6)}
  .app{margin-top:auto;display:flex;flex-direction:column;align-items:center}
  .app img{width:132px;height:132px;border-radius:30px;box-shadow:0 18px 50px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.08)}
  .app b{margin-top:16px;font-size:21px;font-weight:700;text-shadow:0 2px 12px rgba(0,0,0,.7)}
  .go{margin-top:auto;width:100%;max-width:420px;display:block;padding:19px;border-radius:20px;font-size:19px;font-weight:700;
    color:#fff;text-decoration:none;background:linear-gradient(90deg,#0a6b4c,#0e8a62);box-shadow:0 10px 30px rgba(10,107,76,.5)}
  .web{margin-top:20px;font-size:17px;font-weight:600;color:#fff;background:none;border:0;text-decoration:underline;text-underline-offset:5px;padding:6px}
</style>
</head>
<body>
<div class="bg"></div>
<main>
  <h1>PIXIL</h1>
  <p class="sub">Get the full Pixil experience on your ${device}.</p>
  <div class="app"><img src="/about/icon.png" alt="Pixil"><b>Pixil for ${os}</b></div>
  <a class="go" id="go" href="${open}">Continue in App</a>
  <button class="web" id="web">Continue in browser</button>
</main>
<script>
  document.getElementById('web').onclick = function () {
    document.cookie = 'pixil_web=1; path=/; max-age=2592000; SameSite=Lax';
    location.reload();
  };

</script>
</body>
</html>`, { headers: { 'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'no-store', Vary: 'User-Agent, Cookie' } });
}

// Phones that chose "Continue in browser": like Roblox's mobile site, you browse the games here,
// but Play (on each game's page, functions/game/[id].js) opens the app, or the store without it.
async function mobileHome(ios) {
  let games = [];
  try {
    const res = await fetch(`${API_URL}/api/games`, { cf: { cacheTtl: 120 } });
    if (res.ok) games = ((await res.json()).games || []).filter((g) => g.listed && g.status === 'published');
  } catch (err) {}
  const store = ios ? APP_STORE : PLAY_STORE;
  const cards = games.map((g) => `<a class="g" href="/game/${encodeURIComponent(g.id)}">
    <img src="${e(g.thumbnail)}" alt="" loading="lazy"><b>${e(g.name)}</b><span>${e(g.tagline || '')}</span></a>`).join('');
  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Pixil — games</title>
<meta name="description" content="All our games in one app. Free.">
<meta name="theme-color" content="#08060f">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/about/icon.png">
<meta name="apple-itunes-app" content="app-id=6757498584">
<style>
  *{box-sizing:border-box;margin:0}
  body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#fff;background:#08060f;
    padding-bottom:calc(env(safe-area-inset-bottom) + 24px)}
  header{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:10px;
    padding:calc(env(safe-area-inset-top) + 12px) 16px 12px;background:rgba(8,6,15,.92);backdrop-filter:blur(12px);
    border-bottom:1px solid rgba(255,255,255,.07)}
  header img{width:34px;height:34px;border-radius:9px}
  header strong{font-size:20px;font-weight:850;flex:1}
  header a{padding:9px 16px;border-radius:12px;font-size:15px;font-weight:700;color:#fff;text-decoration:none;
    background:linear-gradient(90deg,#0a6b4c,#0e8a62)}
  h2{font-size:22px;font-weight:800;margin:20px 16px 12px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:14px 12px;padding:0 16px}
  .g{color:#fff;text-decoration:none;display:flex;flex-direction:column;min-width:0}
  .g img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:14px;background:#1a1626}
  .g b{margin-top:8px;font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .g span{margin-top:2px;font-size:13px;color:rgba(255,255,255,.55);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
</style>
</head>
<body>
<header><img src="/about/icon.png" alt=""><strong>Pixil</strong><a href="${store}">Get the app</a></header>
<h2>Games</h2>
<div class="grid">${cards}</div>
</body>
</html>`, { headers: { 'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'no-store', Vary: 'User-Agent, Cookie' } });
}
