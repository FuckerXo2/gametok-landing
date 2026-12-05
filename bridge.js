/**
 * GameTok Bridge (v1.5.0)
 * https://gametok.co/bridge.js
 * 
 * Lightweight drop-in bridge for indie web games on GameTok.
 * - Auto-detects if running inside the GameTok mobile/web player
 * - Stays completely dormant when running standalone on your own site
 * - Automatically harmonizes viewport, touch actions, and margins inside GameTok
 * - Provides bidirectional postMessage communication (score, pause, resume)
 * - Player identity: GameTok.init() / GameTok.session() give your game the player and a
 *   short-lived signed session your server verifies with the GameTok API
 * - Multiplayer lobby: GameTok.match.* pairs players; your own server runs the gameplay
 *   and reports the result
 * - Own app (v1.4, 2026-12-02): a game shipped as its own app (No Rules FC on Capacitor), or a page that sets
 *   window.GAMETOK_HOST = 'own', has no Pixil app around it: the bridge signs the player in to their Pixil account
 *   itself (GameTok.account.*), keeps the sign-in on the device and asks the GameTok API for the session directly.
 *   Same accounts, same Pixils, same sessions; nothing changes for games inside Pixil.
 */
(function () {
  'use strict';

  // Read configuration from the current script tag
  var currentScript = document.currentScript || (function () {
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      if (scripts[i].src && scripts[i].src.indexOf('bridge.js') !== -1) {
        return scripts[i];
      }
    }
    return null;
  })();

  var creatorName = (currentScript && currentScript.getAttribute('data-creator-name')) || '';
  var creatorHandle = (currentScript && currentScript.getAttribute('data-creator-handle')) || '';
  var gameTitle = (currentScript && currentScript.getAttribute('data-game-title')) || '';

  // Environment detection: are we inside GameTok?
  var isInIframe = (function () {
    try {
      return window.self !== window.top;
    } catch (e) {
      return true;
    }
  })();

  var urlParams = new URLSearchParams(window.location.search);
  var hasGameTokParam = urlParams.get('gametok') === '1' || urlParams.get('gt') === '1';
  var hasReferrer = document.referrer && (
    document.referrer.indexOf('gametok.co') !== -1 ||
    document.referrer.indexOf('games.gametok.co') !== -1 ||
    document.referrer.indexOf('pixil.fun') !== -1 ||
    document.referrer.indexOf('localhost') !== -1
  );

  // The GameTok app runs games at the top of its WebView (not in a frame): messages to and from the
  // app go through window.ReactNativeWebView, and the app's replies arrive as message events with
  // no source (a frame's would have one).
  var inApp = !!(window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function');
  // its own app (Capacitor) or a page that says so: the bridge is the host
  var isOwn = !inApp && !isInIframe && !!(window.GAMETOK_HOST === 'own' ||
    (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()));
  var gameId = (currentScript && currentScript.getAttribute('data-game-id')) || window.GAMETOK_GAME_ID || '';
  var isGameTok = isInIframe || inApp || isOwn || hasGameTokParam || hasReferrer;
  // Did this message come from GameTok (the frame that embeds us, or the app)?
  function fromHost(event) { return inApp ? (event.source === null || event.source === window) : event.source === window.parent; }

  // Apply seamless responsive viewport styles inside GameTok iframe
  if (isGameTok) {
    var injectStyle = function () {
      var style = document.createElement('style');
      style.id = 'gametok-bridge-styles';
      style.textContent = [
        'html, body {',
        '  margin: 0 !important;',
        '  padding: 0 !important;',
        '  width: 100% !important;',
        '  height: 100% !important;',
        '  overflow: hidden !important;',
        '  -webkit-touch-callout: none !important;',
        '  -webkit-user-select: none !important;',
        '  user-select: none !important;',
        '  touch-action: manipulation !important;',
        '  background-color: transparent !important;',
        '}',
        'canvas {',
        '  display: block !important;',
        '  touch-action: none !important;',
        '}'
      ].join('\n');
      if (document.head) {
        document.head.appendChild(style);
      } else {
        document.addEventListener('DOMContentLoaded', function () {
          document.head.appendChild(style);
        });
      }
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', injectStyle);
    } else {
      injectStyle();
    }
  }

  // Event handlers registry
  var listeners = {
    pause: [],
    resume: [],
    mute: [],
    unmute: [],
    restart: [],
    player: [],  // the player signed in or out on GameTok (call init() again for the new session)
    signin: []   // own app: the game asked for sign-in (GameTok.signIn()): show your sign-in screen
  };

  // Pending player-session requests, answered by the parent GameTok player.
  var pendingSessions = {};
  var SESSION_TIMEOUT_MS = 6000;
  var currentPlayer = null;
  var API_BASE = 'https://gametok-backend-267787411422.europe-west2.run.app/api';
  var cachedSession = null; // { session, expiresAt }

  // Listen to incoming messages from the parent GameTok player
  function onHostMessage(event) {
    if (!event.data) return;
    var data = event.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { return; } }   // (the app sends strings)
    if (!data || typeof data !== 'object') return;
    var type = data.type || data.action || '';

    if (type === 'GAMETOK_PLAYER_SESSION') {
      // Only GameTok may answer (not another window or iframe).
      if (!fromHost(event)) return;
      var pending = pendingSessions[data.requestId];
      if (!pending) return;
      delete pendingSessions[data.requestId];
      clearTimeout(pending.timer);
      if (data.ok) {
        currentPlayer = data.player || null;
        cachedSession = { session: data.session, expiresAt: Date.now() + (data.expiresIn || 0) * 1000 };
        pending.resolve({ player: data.player, session: data.session, mode: data.mode, expiresIn: data.expiresIn });
      } else {
        pending.reject(bridgeError(data.code || 'SESSION_FAILED', data.error || 'GameTok could not create a player session'));
      }
      return;
    }

    if (type === 'GAMETOK_PLAYER_CHANGED') {
      if (!fromHost(event)) return;
      cachedSession = null; currentPlayer = null;
      listeners.player.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
      return;
    }

    if (type === 'gt-pause' || type === 'GAMETOK_PAUSE') {
      listeners.pause.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
    } else if (type === 'gt-resume' || type === 'GAMETOK_RESUME') {
      listeners.resume.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
    } else if (type === 'gt-mute' || type === 'GAMETOK_MUTE') {
      listeners.mute.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
    } else if (type === 'gt-unmute' || type === 'GAMETOK_UNMUTE') {
      listeners.unmute.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
    } else if (type === 'gt-restart' || type === 'GAMETOK_RESTART') {
      listeners.restart.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
    }
  }
  window.addEventListener('message', onHostMessage);
  if (inApp) document.addEventListener('message', onHostMessage);   // (Android WebView delivers here)

  // Post message safely to parent window
  function postToParent(message) {
    if (inApp) window.ReactNativeWebView.postMessage(JSON.stringify(message));
    else if (window.parent && window.parent !== window) {
      window.parent.postMessage(message, '*');
    }
  }

  function bridgeError(code, message) {
    var err = new Error(message);
    err.code = code;
    return err;
  }

  // ---- Own app: the player's Pixil sign-in, kept on this device ----
  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  function randomId(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function deviceId() { var d = store.get('gametok.device'); if (!d) { d = randomId('dev_'); store.set('gametok.device', d); } return d; }
  function auth() { return store.get('gametok.auth'); }          // { token, user } or null
  function playerChanged() {
    cachedSession = null; currentPlayer = null;
    listeners.player.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
  }
  function api(method, path, body, token) {
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(API_BASE + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw bridgeError(data.code || ('HTTP_' + res.status), data.error || 'Something went wrong');
        return data;
      });
    });
  }
  // a reply that signs them in ({ token, user }), or one that wants the emailed code ({ requireCode, email })
  function signedIn(data) {
    if (data && data.token) { store.set('gametok.auth', { token: data.token, user: data.user || null }); playerChanged(); return { user: data.user || null }; }
    if (data && data.requireCode) return { requireCode: true, email: data.email, message: data.message };
    throw bridgeError('SIGN_IN_FAILED', (data && data.error) || 'Could not sign in');
  }
  // Sign in with the Pixil app (v1.5): ask the API, open the Pixil app (it asks the player), collect the sign-in with
  // the secret only this page holds. Checks every 2 s while the game is on screen, and at once when it comes back.
  var stopPixil = function () {};
  function viaPixil(opts) {
    stopPixil();
    return api('POST', '/auth/handoff', { app: gameId }).then(function (h) {
      return new Promise(function (resolve, reject) {
        var t0 = Date.now(), left = false, timer = null;
        function onLeave() { left = true; }
        function stop() { clearTimeout(timer); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('blur', onLeave); window.removeEventListener('pagehide', onLeave); stopPixil = function () {}; }
        function onShow() { if (document.hidden) left = true; else poll(); }
        function poll() {
          clearTimeout(timer);
          if (document.hidden) return;
          api('POST', '/auth/handoff/' + h.id + '/claim', { secret: h.secret }).then(function (d) {
            if (!d.pending) { stop(); resolve(signedIn(d)); return; }
            if (Date.now() - t0 > 5 * 60000) { stop(); reject(bridgeError('EXPIRED', 'That took too long. Try again.')); return; }
            timer = setTimeout(poll, 2000);
          }).catch(function (e) { stop(); reject(e); });
        }
        stopPixil = function () { stop(); reject(bridgeError('CANCELLED', 'Cancelled')); };
        document.addEventListener('visibilitychange', onShow); window.addEventListener('blur', onLeave); window.addEventListener('pagehide', onLeave);
        location.href = h.open;
        timer = setTimeout(poll, 2000);
        // still here after a few seconds: the Pixil app may not be on this phone (keeps waiting: phones are slow to switch)
        setTimeout(function () { if (!left && !document.hidden && opts && opts.notOpened) opts.notOpened(); }, 4000);
      });
    });
  }
  // Buying Pixils in a game's own app (v1.5): Apple's or Google's store through the app's PixilStore module (StoreKit 2 /
  // Play Billing; Android answers with platform 'android' and a purchase token), then the
  // Pixil API checks Apple's signature and credits the account; the purchase is finished only after that, so one
  // that never reached the API is sent again next time (retryPurchases).
  function storeModule() {
    var C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform()) return null;
    return (C.Plugins && C.Plugins.PixilStore) || (C.registerPlugin ? C.registerPlugin('PixilStore') : null);
  }
  function verifyPurchase(p) {
    var a = auth(); if (!a || !a.token) return Promise.reject(bridgeError('NOT_SIGNED_IN', 'Sign in to buy Pixils'));
    return api('POST', '/tokbux/verify', { platform: p.platform || 'ios', productId: p.productId, token: p.token || p.jws }, a.token).then(function (d) {
      // (a fresh session next time: it carries the new balance)
      return storeModule().finish({ transactionId: p.transactionId }).then(function () { cachedSession = null; return d; });
    });
  }
  function retryPurchases() {
    var m = storeModule(), a = auth(); if (!m || !a || !a.token) return Promise.resolve(0);
    return m.unfinished().then(function (r) {
      var list = (r && r.list) || [];
      return Promise.all(list.map(function (p) { return verifyPurchase(p).catch(function () {}); })).then(function () { return list.length; });
    }).catch(function () { return 0; });
  }
  function ownSession() {
    if (!gameId) return Promise.reject(bridgeError('NO_GAME_ID', 'Set data-game-id on the bridge script (the game\'s GameTok id)'));
    var a = auth(), headers = { 'Content-Type': 'application/json' };
    if (a && a.token) headers.Authorization = 'Bearer ' + a.token;
    else { var c = store.get('gametok.client'); if (!c) { c = randomId('guest_'); store.set('gametok.client', c); } headers['X-Client-Id'] = c; }
    return fetch(API_BASE + '/games/' + encodeURIComponent(gameId) + '/player-session', { method: 'POST', headers: headers }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (r) {
        // signed out elsewhere (or a sign-in the server doesn't know): a guest now, with a guest session
        if (a && a.token && (res.status === 401 || r.code === 'NO_PLAYER')) { store.set('gametok.auth', null); playerChanged(); return ownSession(); }
        if (!res.ok) throw bridgeError(r.code || 'SESSION_FAILED', r.error || 'Could not start a player session');
        currentPlayer = r.player || null;
        cachedSession = { session: r.session, expiresAt: Date.now() + (r.expiresIn || 0) * 1000 };
        return { player: r.player, session: r.session, mode: r.mode, expiresIn: r.expiresIn };
      });
    });
  }

  function requestPlayerSession() {
    if (isOwn) return ownSession();
    return new Promise(function (resolve, reject) {
      if (!isInIframe && !inApp) {
        reject(bridgeError('NOT_IN_GAMETOK', 'Not running inside GameTok. Test your game in the dashboard test player.'));
        return;
      }
      var requestId = 'gts_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2);
      var timer = setTimeout(function () {
        delete pendingSessions[requestId];
        reject(bridgeError('NO_RESPONSE', 'The GameTok player did not answer. Make sure the game is opened from GameTok.'));
      }, SESSION_TIMEOUT_MS);
      pendingSessions[requestId] = { resolve: resolve, reject: reject, timer: timer };
      postToParent({ type: 'GAMETOK_PLAYER_SESSION_REQUEST', requestId: requestId });
    });
  }

  // A session good for at least another minute (reused for lobby calls).
  function sessionToken() {
    if (cachedSession && cachedSession.expiresAt - Date.now() > 60000) return Promise.resolve(cachedSession.session);
    return requestPlayerSession().then(function (r) { return r.session; });
  }

  function lobby(method, path, body) {
    return sessionToken().then(function (token) {
      return fetch(API_BASE + path, {
        method: method,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: body ? JSON.stringify(body) : undefined
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = bridgeError(data.code || ('HTTP_' + res.status), data.error || 'Match request failed');
          if (data.match) err.match = data.match;
          throw err;
        }
        return data.match || null;
      });
    });
  }

  var sessionStartTime = Date.now();
  var sessionSent = false;

  function reportSession(score) {
    if (sessionSent) return;
    sessionSent = true;
    var duration = Math.round((Date.now() - sessionStartTime) / 1000);
    postToParent({
      type: 'GAMETOK_SESSION_END',
      durationSeconds: duration,
      score: typeof score === 'number' ? score : 0
    });
  }

  window.addEventListener('beforeunload', function () {
    reportSession();
  });

  // The public GameTok SDK API
  var GameTok = {
    isGameTok: isGameTok,
    version: '1.5.0',

    // Who's playing? Resolves { player: { id, name, avatar, guest }, session, mode, expiresIn }.
    // player.id is unique to this player in your game only. Send `session` to your server and
    // check it with POST https://gametok-backend-267787411422.europe-west2.run.app/api/developer/sessions/verify
    // before trusting it. mode is 'test' in the dashboard test player and 'live' in GameTok.
    init: function () {
      return requestPlayerSession();
    },

    // A fresh session token (they last 15 minutes). Ask for one whenever you call your server.
    session: function () {
      return requestPlayerSession().then(function (r) {
        return { session: r.session, expiresIn: r.expiresIn };
      });
    },

    // The player from the last init()/session() call, or null.
    getPlayer: function () {
      return currentPlayer;
    },

    // Ask GameTok to show its sign-in (a guest who wants to keep their progress everywhere).
    // When they sign in, on('player') fires: call init() again for the signed-in player.
    signIn: function () {
      if (isOwn) { listeners.signin.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } }); return; }
      postToParent({ type: 'GAMETOK_SIGN_IN_REQUEST' });
    },

    // Where the game is running: 'app' (inside Pixil), 'frame' (a GameTok web page), 'own' (its own app), or null.
    host: inApp ? 'app' : isInIframe ? 'frame' : isOwn ? 'own' : null,

    // Own app only: the player's Pixil account on this device. Every call that signs in resolves { user }, or
    // { requireCode, email } when the account wants the 6-digit code from their email first (then verifyCode).
    account: {
      get: function () { var a = auth(); return { signedIn: !!(a && a.token), user: (a && a.user) || null }; },
      login: function (username, password) {
        return api('POST', '/auth/login', { username: username, password: password, deviceId: deviceId() }).then(signedIn);
      },
      verifyCode: function (email, code) {
        return api('POST', '/auth/verify-code', { email: email, code: code, deviceId: deviceId(), deviceName: gameTitle || document.title }).then(signedIn);
      },
      // { username, password, email, birthday: 'YYYY-MM-DD', displayName }
      signup: function (f) { return api('POST', '/auth/signup', f || {}).then(signedIn); },
      // Apple / Google, with the token from the platform's own sign-in sheet: { identityToken } or { idToken }
      oauth: function (provider, payload) {
        var body = { provider: provider }; for (var k in (payload || {})) body[k] = payload[k];
        return api('POST', '/auth/oauth', body).then(signedIn);
      },
      logout: function () {
        var a = auth(); store.set('gametok.auth', null); playerChanged();
        return a && a.token ? api('POST', '/auth/logout', null, a.token).catch(function () {}) : Promise.resolve();
      },
      // Sign in with the Pixil app on this phone: resolves { user } once the player says yes there; rejects EXPIRED
      // (5 minutes) or CANCELLED (cancelPixil). opts.notOpened(): the Pixil app didn't seem to open (maybe not installed)
      viaPixil: viaPixil,
      cancelPixil: function () { stopPixil(); },
      // deletes the Pixil account for good (everywhere: Pixil and every game), then signs out here. Apple requires it in
      // any app where an account can be made. proof: the password (or, for an account with none, the username)
      deleteAccount: function (proof) {
        var a = auth(); if (!a || !a.token) return Promise.reject(bridgeError('NOT_SIGNED_IN', 'Sign in first'));
        return api('DELETE', '/auth/delete-account', { password: proof, confirm: proof }, a.token).then(function () { store.set('gametok.auth', null); playerChanged(); return { deleted: true }; });
      },
      // spends Pixils on one of this game's items (a hero rental: '<game>:<hero>~<days>d') at the price the player was
      // shown; rejects NOT_ENOUGH_TOKBUX or PRICE_CHANGED. The next session() carries the new balance and what they own.
      spend: function (itemId, price) {
        var a = auth(); if (!a || !a.token) return Promise.reject(bridgeError('NOT_SIGNED_IN', 'Sign in first'));
        return api('POST', '/avatar/buy', { itemId: itemId, price: price }, a.token).then(function (d) { cachedSession = null; return d; });
      },
      // Friends are the Pixil account's (the people it follows): the same list in Pixil and every game.
      // findPlayers(text) -> [{ id, username, name, avatar }]; addFriend(id) -> { following: true } (never unfollows)
      findPlayers: function (q) {
        q = String(q || '').trim(); if (q.length < 2) return Promise.resolve([]);
        return api('GET', '/users/search/' + encodeURIComponent(q.slice(0, 30))).then(function (d) {
          var me = (auth() || {}).user || {};
          return (d.users || []).filter(function (u) { return u.id !== me.id; })
            .map(function (u) { return { id: u.id, username: u.username, name: u.displayName || u.username, avatar: u.avatar || null }; });
        });
      },
      addFriend: function (id) {
        var a = auth(); if (!a || !a.token) return Promise.reject(bridgeError('NOT_SIGNED_IN', 'Sign in first'));
        var go = function () { return api('POST', '/users/' + encodeURIComponent(id) + '/follow', null, a.token); };
        // (the API's follow is a toggle: if they were already followed, follow them again)
        return go().then(function (d) { return d.following ? d : go(); });
      },
      // the signed-in player's account token, for calls the game makes to the GameTok API itself (spending Pixils)
      token: function () { var a = auth(); return (a && a.token) || null; }
    },

    // Own app only: buying Pixils with Apple. available() false in a browser or inside Pixil (Pixil has its own store).
    //   packs() -> [{ id, pixils, price }]   buy(id) -> { bought: true } | { cancelled: true } | { pending: true }
    store: {
      available: function () { return !!storeModule(); },
      packs: function () {
        var m = storeModule(); if (!m) return Promise.reject(bridgeError('NO_STORE', 'Buy Pixils in the Pixil app'));
        return api('GET', '/tokbux/packs?app=' + encodeURIComponent(gameId)).then(function (d) {
          var amounts = d.packs || {}, ids = Object.keys(amounts);
          return m.products({ ids: ids }).then(function (r) {
            return ((r && r.products) || []).map(function (p) { return { id: p.id, pixils: amounts[p.id], price: p.price, value: p.value }; })
              .sort(function (a, b) { return a.pixils - b.pixils; });
          });
        });
      },
      buy: function (id) {
        var m = storeModule(), a = auth();
        if (!m) return Promise.reject(bridgeError('NO_STORE', 'Buy Pixils in the Pixil app'));
        if (!a || !a.token) return Promise.reject(bridgeError('NOT_SIGNED_IN', 'Sign in to buy Pixils'));
        return m.buy({ id: id, account: (a.user && a.user.id) || '' }).then(function (r) {
          if (r.status === 'cancelled') return { cancelled: true };
          if (r.status === 'pending') return { pending: true };
          return verifyPurchase(r).then(function () { return { bought: true }; });
        });
      },
      retry: retryPurchases
    },

    // Multiplayer lobby. GameTok pairs players (by code or quick match) and starts the match
    // when every seat is filled; your server runs the round and reports the winner. No stakes.
    // A match: { id, code, status: open|playing|done|cancelled|void, seats, players: [{ id, name }],
    //            me, winner, result, createdAt, startedAt, endsAt, mode }
    match: {
      create: function (opts) { return lobby('POST', '/matches', { seats: (opts && opts.seats) || 2 }); },
      join: function (code) { return lobby('POST', '/matches/join', { code: code }); },
      quick: function (opts) { return lobby('POST', '/matches/quick', { seats: (opts && opts.seats) || 2 }); },
      current: function () { return lobby('GET', '/matches/current'); },
      leave: function () {
        return lobby('GET', '/matches/current').then(function (m) {
          return m ? lobby('POST', '/matches/' + encodeURIComponent(m.id) + '/leave') : null;
        });
      },
      // Calls fn(match) whenever your current match changes (polls every 2 s). Returns unsubscribe().
      onUpdate: function (fn) {
        var stopped = false, lastJson = '', lastId = null, timer = null;
        function tick() {
          if (stopped) return;
          var req = lastId ? lobby('GET', '/matches/' + encodeURIComponent(lastId)) : lobby('GET', '/matches/current');
          req.then(function (m) {
            var json = JSON.stringify(m);
            if (json !== lastJson) { lastJson = json; try { fn(m); } catch (e) { console.error(e); } }
            // Follow a match until it finishes, then go back to watching for the next one.
            lastId = m && (m.status === 'open' || m.status === 'playing') ? m.id : null;
          }).catch(function () {}).then(function () { if (!stopped) timer = setTimeout(tick, 2000); });
        }
        tick();
        return function () { stopped = true; clearTimeout(timer); };
      }
    },

    // Notify GameTok that the game has finished loading and is ready
    ready: function () {
      postToParent({
        type: 'GAMETOK_READY',
        version: '1.5.0',
        creatorName: creatorName,
        creatorHandle: creatorHandle,
        title: gameTitle || document.title
      });
    },

    // Submit player score to GameTok global leaderboards & rewards
    submitScore: function (score) {
      if (typeof score !== 'number' && typeof score !== 'string') return;
      var numScore = parseInt(score, 10);
      if (isNaN(numScore)) return;

      postToParent({
        type: 'GAMETOK_SCORE',
        score: numScore
      });
    },

    // Notify GameTok that game over state has been reached
    gameOver: function (finalScore) {
      var payload = { type: 'GAMETOK_GAME_OVER' };
      if (typeof finalScore === 'number') {
        payload.score = finalScore;
      }
      reportSession(finalScore);
      postToParent(payload);
    },

    // Record custom analytics events
    recordEvent: function (eventName, eventData) {
      postToParent({
        type: 'GAMETOK_EVENT',
        event: eventName,
        data: eventData || {}
      });
    },

    // Register callback listeners (pause, resume, mute, unmute, restart, player)
    on: function (eventName, callback) {
      if (listeners[eventName] && typeof callback === 'function') {
        listeners[eventName].push(callback);
      }
    },

    // Get current creator metadata attached to this game
    getCreatorInfo: function () {
      return {
        creatorName: creatorName,
        creatorHandle: creatorHandle,
        gameTitle: gameTitle || document.title
      };
    }
  };

  // Expose to window
  window.GameTok = GameTok;

  // Auto-send ready event once DOM is loaded
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(GameTok.ready, 100);
  } else {
    window.addEventListener('load', function () {
      setTimeout(GameTok.ready, 100);
    });
  }
})();
