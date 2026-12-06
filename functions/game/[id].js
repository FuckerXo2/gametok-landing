// pixil.fun/game/:id — a shared game. With Pixil installed the phone opens the app instead of this page;
// otherwise: the game's picture, "Open in Pixil" and the store (functions-lib/get-app.js).
import { API_URL, getAppPage } from '../../functions-lib/get-app.js';

export async function onRequest(context) {
  const gameId = context.params.id;
  const url = new URL(context.request.url);
  if (!gameId) return Response.redirect(new URL('/', url).toString(), 302);

  let gameName = gameId.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  let image = `https://games.gametok.co/thumbnails/${encodeURIComponent(gameId)}.png`;
  let gameDesc = '';
  try {
    const res = await fetch(`${API_URL}/api/games/${encodeURIComponent(gameId)}`);
    if (res.ok) {
      const data = await res.json();
      const game = data.game || data;
      if (game?.id) {
        if (game.name) gameName = game.name;
        if (game.description) gameDesc = game.description;
        if (game.thumbnail) image = game.thumbnail;
      }
    }
  } catch (e) {}

  // an invite (?from=<name>): the preview says who's asking
  const from = (url.searchParams.get('from') || '').replace(/[^\w .#-]/g, '').slice(0, 20).trim();
  const squadInvite = url.searchParams.has('squad') || url.searchParams.has('room');
  return getAppPage(context.request, {
    title: gameName,
    line: from ? `${from} invited you to play. Get Pixil to join them.`
      : squadInvite ? `Your friend wants you in their squad. Open Pixil to join them.` : (gameDesc || `Play ${gameName} on Pixil.`),
    image,
    pageUrl: `https://pixil.fun/game/${encodeURIComponent(gameId)}${url.search}`,
    openLabel: 'Play',
    appUrl: `gametok://game/${encodeURIComponent(gameId)}${url.search}`,   // keeps ?squad= / ?room= (a friend's invite)
    previewTitle: from ? `${from} invited you to play ${gameName} 🎮` : squadInvite ? `Join my squad in ${gameName} 🎮` : `Play ${gameName} on Pixil 🎮`,
    previewText: from ? `Tap to join them on Pixil. ${gameDesc}`.trim() : (gameDesc || `Play ${gameName} on Pixil.`),
  });
}

