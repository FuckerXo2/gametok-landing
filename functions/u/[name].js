// pixil.fun/u/:username — a shared profile. With Pixil installed the phone opens the app on that profile;
// otherwise: their picture, "Open in Pixil" and the store (functions-lib/get-app.js).
import { API_URL, getAppPage } from '../../functions-lib/get-app.js';

export async function onRequest(context) {
  const username = String(context.params.name || '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 30);
  if (!username) return Response.redirect(new URL('/', context.request.url).toString(), 302);
  let name = `@${username}`;
  let image = 'https://pixil.fun/about/icon.png';
  let round = false;
  try {
    const res = await fetch(`${API_URL}/api/users/${encodeURIComponent(username)}`);
    if (res.ok) {
      const u = (await res.json()).user;
      if (u?.displayName) name = u.displayName;
      if (typeof u?.avatar === 'string' && /^https:\/\//.test(u.avatar)) { image = u.avatar; round = true; }
    }
  } catch (e) {}
  return getAppPage(context.request, {
    title: name,
    line: `@${username} is on Pixil. Get the app to add them and play together.`,
    image,
    imageRound: round,
    pageUrl: `https://pixil.fun/u/${username}`,
    appUrl: `gametok://u/${username}`,
    previewTitle: `Add ${name} on Pixil`,
    previewText: `@${username} is on Pixil. Play games together.`,
  });
}
