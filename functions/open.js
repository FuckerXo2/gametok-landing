// pixil.fun/open: "Continue in App" on iPhone points at gametok.co/open, a link the app claims. With Pixil installed
// iOS opens the app and this never runs; without it the visit lands here: the store for this phone.
import { APP_STORE, PLAY_STORE } from '../functions-lib/get-app.js';

export async function onRequest(context) {
  const ua = context.request.headers.get('user-agent') || '';
  return Response.redirect(/Android/i.test(ua) ? PLAY_STORE : APP_STORE, 302);
}
