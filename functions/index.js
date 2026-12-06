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

// Phones that chose "Continue in browser": the app's Games home (gametok/src/components/GamesHome.tsx), same
// layout and look, but every game opens its page (functions/game/[id].js), whose Play opens the app or the store.
// No playing in the phone browser (like Roblox).
const FEATURED_GAME = 'knockout';   // same as the app's
async function mobileHome(ios) {
  let games = [], live = {};
  try {
    const [res, lr] = await Promise.all([
      fetch(`${API_URL}/api/games`, { cf: { cacheTtl: 120 } }),
      fetch(`${API_URL}/api/games/live`).catch(() => null),
    ]);
    if (res.ok) games = ((await res.json()).games || []).filter((g) => g.listed && g.status === 'published');
    if (lr && lr.ok) live = (await lr.json()).playing || {};
  } catch (err) {}
  const store = ios ? APP_STORE : PLAY_STORE;
  const byPlays = [...games].sort((a, b) => (b.plays || 0) - (a.plays || 0));
  const popular = byPlays.filter((g) => g.id !== FEATURED_GAME).slice(0, 5);
  const rest = byPlays.filter((g) => !popular.includes(g));
  const featured = rest.find((g) => g.id === FEATURED_GAME) || rest[0];
  const grid = rest.filter((g) => g !== featured);
  const meta = (g) => live[g.id] > 0 ? `<span class="m live"><i></i>${Number(live[g.id]).toLocaleString()} playing now</span>`
    : `<span class="m">${e(g.tagline || '')}</span>`;
  // tapping a game goes straight to the app at that game, or the store (no page in between).
  // iOS: gametok.co/game/* is claimed by the app; without it -> pixil.fun/game/* -> the App Store.
  const play = (g) => ios ? `https://gametok.co/game/${encodeURIComponent(g.id)}`
    : `intent://game/${encodeURIComponent(g.id)}#Intent;scheme=gametok;package=com.vogeza;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE)};end`;
  const card = (g, cls) => `<a class="${cls}" href="${e(play(g))}"><img src="${e(g.thumbnail)}" alt=""><b>${e(g.name)}</b>${meta(g)}</a>`;
  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Pixil — games</title>
<meta name="description" content="All our games in one app. Free.">
<meta name="theme-color" content="#08090a">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/about/icon.png">
<meta name="apple-itunes-app" content="app-id=6757498584">
<style>
  *{box-sizing:border-box;margin:0}
  body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#fff;background:#08090a;
    padding-bottom:calc(env(safe-area-inset-bottom) + 40px)}
  a{color:#fff;text-decoration:none}
  .top{position:relative;height:calc(env(safe-area-inset-top) + 236px);
    background:radial-gradient(90% 85% at 75% 40%,rgba(71,171,154,.38) 0%,rgba(71,171,154,.1) 45%,rgba(8,9,10,0) 75%),
      linear-gradient(180deg,#0d1514 0%,#08090a 100%)}
  .bar{position:absolute;left:16px;right:16px;top:calc(env(safe-area-inset-top) + 6px);display:flex;justify-content:space-between;align-items:center}
  .logo{display:flex;align-items:center;gap:9px;font-weight:850;font-size:19px}
  .logo img{width:40px;height:40px;border-radius:20px}
  .get{display:flex;align-items:center;gap:6px;background:#000;border-radius:999px;padding:5px 14px 5px 5px;font-weight:800;font-size:15px}
  .get img{width:30px;height:30px;border-radius:15px}
  .hey{position:absolute;left:18px;right:18px;top:calc(env(safe-area-inset-top) + 86px)}
  .hey h1{font-size:26px;font-weight:900;letter-spacing:-.6px;line-height:29px}
  .hey p{color:rgba(255,255,255,.65);font-size:14px;margin-top:8px}
  .pill{display:inline-flex;align-items:center;gap:6px;background:#47ab9a;border-radius:999px;padding:8px 14px;margin-top:12px;font-weight:800;font-size:14px}
  h2{font-size:19px;font-weight:800;letter-spacing:-.2px;margin:20px 16px 10px}
  .row{display:flex;gap:10px;overflow-x:auto;padding:0 16px;scrollbar-width:none}
  .row::-webkit-scrollbar{display:none}
  .r{flex:0 0 150px;min-width:0}
  .r img{width:150px;height:90px}
  img{display:block;object-fit:cover;border-radius:14px;background:#181a1c}
  .f{display:block;margin:0 16px 14px}
  .f img,.c img{width:100%;height:120px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0 16px}
  .c{min-width:0}
  b{display:block;font-weight:700;font-size:13px;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .m{display:block;color:rgba(255,255,255,.55);font-size:12px;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .live{color:#2fd17a;font-weight:700}
  .live i{display:inline-block;width:7px;height:7px;border-radius:4px;background:#2fd17a;margin-right:5px}
</style>
</head>
<body>
<div class="top">
  <div class="bar">
    <span class="logo"><img src="/about/icon.png" alt="">Pixil</span>
    <a class="get" href="${store}"><img src="/about/icon.png" alt="">Get the app</a>
  </div>
  <div class="hey">
    <h1>Hey,<br>ready?</h1>
    <p>Play with your friends in the Pixil app</p>
    <a class="pill" href="${store}">Get Pixil free</a>
  </div>
</div>
${popular.length ? `<h2>Popular</h2><div class="row">${popular.map((g) => card(g, 'r')).join('')}</div>` : ''}
${featured ? `<h2>For you</h2>${card(featured, 'f')}` : ''}
<div class="grid">${grid.map((g) => card(g, 'c')).join('')}</div>
</body>
</html>`, { headers: { 'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'no-store', Vary: 'User-Agent, Cookie' } });
}
