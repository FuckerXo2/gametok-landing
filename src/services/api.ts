// GameTok Web API Service — direct port of mobile api.ts
// Shares the same Railway backend as the mobile app

import { normalizeOrientation, type Orientation } from '../constants/orientation';

export const API_URL = 'https://gametok-backend-267787411422.europe-west2.run.app/api';
const GAMES_HOST = 'https://games.gametok.co';
const API_ORIGIN = API_URL.replace(/\/api$/, '');

// ─── Client ID ───────────────────────────────────────────────
const getClientId = () => {
  let clientId = localStorage.getItem('clientId');
  if (!clientId) {
    clientId = `gtk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem('clientId', clientId);
  }
  return clientId;
};

// ─── Token Management ────────────────────────────────────────
export const setToken = (token: string | null) => {
  if (token) localStorage.setItem('authToken', token);
  else localStorage.removeItem('authToken');
};

export const getToken = () => localStorage.getItem('authToken');

// ─── Request Helpers ─────────────────────────────────────────
const headers = () => {
  const token = getToken();
  return {
    'Content-Type': 'application/json',
    'X-Client-Id': getClientId(),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const request = async (endpoint: string, options: RequestInit = {}, timeoutMs?: number) => {
  const externalSignal = options.signal as AbortSignal | undefined;
  const controller = new AbortController();
  let didTimeout = false;
  const timeout = timeoutMs
    ? setTimeout(() => { didTimeout = true; controller.abort(); }, timeoutMs)
    : null;

  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const { signal: _, ...restOptions } = options;
    const response = await fetch(`${API_URL}${endpoint}`, {
      ...restOptions,
      headers: { ...headers(), ...(options.headers as Record<string, string> || {}) },
      signal: controller.signal,
    });

    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text.trim());
    } catch (e) {
      if (!response.ok) throw new Error('Server returned invalid response');
      return null;
    }

    if (!response.ok) {
      const error: any = new Error(data.error || data.message || 'Request failed.');
      error.status = response.status;
      throw error;
    }

    return data;
  } catch (error: any) {
    if (didTimeout) {
      const timeoutError: any = new Error('Request timed out.');
      timeoutError.code = 'REQUEST_TIMEOUT';
      throw timeoutError;
    }
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
};

const requestJsonIfAvailable = async (endpoint: string, options: RequestInit = {}) => {
  try {
    const response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers: headers(),
    });
    const text = await response.text();
    const trimmed = text.trim();
    if (!response.ok || !trimmed) return null;
    try { return JSON.parse(trimmed); } catch { return null; }
  } catch { return null; }
};

// ─── Auth API ────────────────────────────────────────────────
export const auth = {
  signup: async (username: string, password: string, displayName?: string, email?: string) => {
    const data = await request('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ username, password, displayName, email }),
    });
    setToken(data.token);
    return data;
  },
  login: async (username: string, password: string) => {
    const data = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setToken(data.token);
    return data;
  },
  oauth: async (provider: 'apple' | 'google', oauthData: any) => {
    const data = await request('/auth/oauth', {
      method: 'POST',
      body: JSON.stringify({ provider, ...oauthData }),
    });
    setToken(data.token);
    return data;
  },
  logout: async () => {
    try { await request('/auth/logout', { method: 'POST' }); } catch (e) {}
    setToken(null);
  },
  me: async () => request('/auth/me'),
  deleteAccount: async () => {
    await request('/auth/delete-account', { method: 'DELETE' });
    setToken(null);
  },
};

// ─── Users API ───────────────────────────────────────────────
export const users = {
  get: async (userId: string) => request(`/users/${userId}`),
  created: async (userId: string, limit = 30) => request(`/users/${userId}/created?limit=${limit}`),
  update: async (userId: string, data: { username?: string; displayName?: string; bio?: string; avatar?: string }) => {
    return request(`/users/${userId}`, { method: 'PUT', body: JSON.stringify(data) });
  },
  follow: async (userId: string) => request(`/users/${userId}/follow`, { method: 'POST' }),
  followers: async (userId: string) => request(`/users/${userId}/followers`),
  following: async (userId: string) => request(`/users/${userId}/following`),
  played: async (userId: string, limit = 30) => request(`/users/${userId}/played?limit=${limit}`),
  search: async (query: string) => request(`/users/search/${encodeURIComponent(query)}`),
  recommended: async () => request('/users/recommended'),
};

// ─── Games API ───────────────────────────────────────────────
export const games = {
  list: async (limit = 10, offset = 0, options?: { sort?: string }) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (options?.sort) params.set('sort', options.sort);
    return request(`/games?${params.toString()}`);
  },
  discoverLanes: async (tab: string, limit = 12) => {
    return request(`/games/discover-lanes?tab=${tab}&limit=${limit}`);
  },
  top: async (tab: string, limit = 10) => {
    const data = await requestJsonIfAvailable(`/games/top?tab=${tab}&limit=${limit}`);
    return data || { tab, games: [] };
  },
  search: async (query: string, limit = 50) => {
    return request(`/games/search?q=${encodeURIComponent(query)}&limit=${limit}`);
  },
  get: async (gameId: string) => request(`/games/${gameId}`),
  // A signed-in player's saved data for a game (cloud save). {} when signed out or nothing saved.
  loadProgress: async (gameId: string): Promise<Record<string, string>> => {
    if (!getToken()) return {};
    try {
      const res = await fetch(`${API_URL}/games/${encodeURIComponent(gameId)}/progress`, { headers: headers() });
      if (!res.ok) return {};
      const data = await res.json();
      return data.storageData || {};
    } catch { return {}; }
  },
  saveProgress: (gameId: string, storageData: Record<string, string>) => {
    if (!getToken()) return;
    fetch(`${API_URL}/games/${encodeURIComponent(gameId)}/progress`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ storageData }), keepalive: true,
    }).catch(() => {});
  },
  // A play: returns { counted, sessionId }. Report time played to the session with sessionTime.
  recordPlay: async (gameId: string) => request(`/games/${gameId}/play`, { method: 'POST' }),
  // The game was shown (became the card on screen).
  recordView: (gameId: string) =>
    fetch(`${API_URL}/games/${encodeURIComponent(gameId)}/view`, { method: 'POST', headers: headers() }).catch(() => {}),
  // Seconds played so far in a session; keepalive lets the last report survive the page closing.
  sessionTime: (gameId: string, sessionId: string, seconds: number, keepalive = false) =>
    fetch(`${API_URL}/games/${encodeURIComponent(gameId)}/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ seconds }), keepalive,
    }).catch(() => {}),
  // Signed, per-game player session handed to a game that calls GameTok.init() (bridge.js).
  // Returns the backend body on success or { ok: false, code, error } so the game gets a reason.
  playerSession: async (gameId: string) => {
    try {
      const response = await fetch(`${API_URL}/games/${encodeURIComponent(gameId)}/player-session`, { method: 'POST', headers: headers() });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return { ok: false, code: data.code || 'SESSION_FAILED', error: data.error || `HTTP ${response.status}` };
      return { ok: true, ...data };
    } catch (err: any) {
      return { ok: false, code: 'NETWORK', error: err?.message || 'Network error' };
    }
  },
};

// ─── Search API ──────────────────────────────────────────────
export const search = {
  trending: async (limit = 12) => {
    const data = await requestJsonIfAvailable(`/search/trending?limit=${limit}`);
    return data || { topics: [] };
  },
  track: async (query: string, source = 'explore') => {
    const data = await requestJsonIfAvailable('/search/track', {
      method: 'POST',
      body: JSON.stringify({ query, source }),
    });
    return data || { success: false, tracked: false };
  },
};

// ─── Scores API ──────────────────────────────────────────────
export const scores = {
  submit: async (gameId: string, score: number) => {
    return request('/scores', { method: 'POST', body: JSON.stringify({ gameId, score }) });
  },
  leaderboard: async (gameId: string, type: 'global' | 'friends' = 'global', limit = 10) => {
    return request(`/scores/leaderboard/${gameId}?type=${type}&limit=${limit}`);
  },
  userScores: async (userId: string, limit = 20) => {
    return request(`/scores/user/${userId}?limit=${limit}`);
  },
};

// ─── Likes API ───────────────────────────────────────────────
export const likes = {
  toggle: async (gameId: string) => request('/likes', { method: 'POST', body: JSON.stringify({ gameId }) }),
  check: async (gameIds: string[]) => request('/likes/check', { method: 'POST', body: JSON.stringify({ gameIds }) }),
  userLikes: async (userId: string) => request(`/likes/user/${userId}`),
};

// ─── Saved Games API (Bookmarks) ─────────────────────────────
export const savedGames = {
  toggle: async (gameId: string) => request('/saved-games', { method: 'POST', body: JSON.stringify({ gameId }) }),
  check: async (gameIds: string[]) => request('/saved-games/check', { method: 'POST', body: JSON.stringify({ gameIds }) }),
  userSaved: async (userId: string) => request(`/saved-games/user/${userId}`),
};

// ─── Feed API ────────────────────────────────────────────────
export const feed = {
  activity: async (limit = 20) => request(`/feed/activity?limit=${limit}`),
  global: async (limit = 20) => request(`/feed/global?limit=${limit}`),
};

// ─── Stories API ─────────────────────────────────────────────
export const stories = {
  list: async () => request('/stories'),
  create: async (mediaUrl: string, mediaType: 'image' | 'video' = 'image', caption?: string) => {
    return request('/stories', { method: 'POST', body: JSON.stringify({ mediaUrl, mediaType, caption }) });
  },
  view: async (storyId: string) => request(`/stories/${storyId}/view`, { method: 'POST' }),
  delete: async (storyId: string) => request(`/stories/${storyId}`, { method: 'DELETE' }),
};

// ─── Messages API ────────────────────────────────────────────
export const messages = {
  getConversations: async () => request('/conversations'),
  getConversation: async (userId: string) => request(`/conversations/${userId}`),
  send: async (data: { conversationId?: string; recipientId?: string; text?: string; gameShare?: { gameId: string } }) => {
    return request('/messages', { method: 'POST', body: JSON.stringify(data) });
  },
  markRead: async (messageId: string) => request(`/messages/${messageId}/read`, { method: 'POST' }),
};

// ─── Comments API ────────────────────────────────────────────
export const comments = {
  list: async (gameId: string, limit = 50) => request(`/comments/${gameId}?limit=${limit}`),
  create: async (gameId: string, text: string, gifUrl?: string) => {
    return request('/comments', { method: 'POST', body: JSON.stringify({ gameId, text, gifUrl }) });
  },
  like: async (commentId: string) => request(`/comments/${commentId}/like`, { method: 'POST' }),
  delete: async (commentId: string) => request(`/comments/${commentId}`, { method: 'DELETE' }),
};

// ─── Moderation API ──────────────────────────────────────────
export const moderation = {
  report: async (userId: string, reason: string, details?: string, contentType?: string, contentId?: string) => {
    return request('/report', { method: 'POST', body: JSON.stringify({ userId, reason, details, contentType, contentId }) });
  },
  block: async (userId: string) => request('/block', { method: 'POST', body: JSON.stringify({ userId }) }),
  unblock: async (userId: string) => request(`/block/${userId}`, { method: 'DELETE' }),
  getBlockedUsers: async () => request('/blocked'),
};

// ─── DreamStream AI Engine API ───────────────────────────────

export type DreamJobProgressUpdate = {
  progress?: number;
  phase?: string;
  statusMessage?: string | null;
  queuePosition?: number;
  queuedAhead?: number;
  queuedTotal?: number;
  runningTotal?: number;
  workerConcurrency?: number;
};

type DreamJobPollOptions = {
  onJobStarted?: (jobId: string) => void;
  onJobProgress?: (update: DreamJobProgressUpdate) => void;
};

function emitDreamJobProgress(statusRes: any, options?: DreamJobPollOptions) {
  if (!statusRes || statusRes.status === 'complete' || statusRes.status === 'error' || statusRes.status === 'canceled') {
    return;
  }
  options?.onJobProgress?.({
    progress: typeof statusRes.progress === 'number' ? statusRes.progress : undefined,
    phase: typeof statusRes.phase === 'string' ? statusRes.phase : undefined,
    statusMessage: statusRes.statusMessage ?? null,
    queuePosition: typeof statusRes.queuePosition === 'number' ? statusRes.queuePosition : undefined,
    queuedAhead: typeof statusRes.queuedAhead === 'number' ? statusRes.queuedAhead : undefined,
    queuedTotal: typeof statusRes.queuedTotal === 'number' ? statusRes.queuedTotal : undefined,
    runningTotal: typeof statusRes.runningTotal === 'number' ? statusRes.runningTotal : undefined,
    workerConcurrency:
      typeof statusRes.workerConcurrency === 'number' ? statusRes.workerConcurrency : undefined,
  });
}

export const ai = {
  cancelDreamJob: async (jobId: string) => request(`/ai/dream/cancel/${jobId}`, { method: 'POST' }),

  narrativeChat: async (messages: { role: 'ai' | 'user'; text: string }[]) => {
    return request('/ai/narrative/chat', { method: 'POST', body: JSON.stringify({ messages }) }, 45000);
  },

  interpretEdit: async (data: {
    instructions: string;
    gameTitle?: string;
    currentSummary?: string;
    conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  }) => {
    return request('/ai/interpret-edit', { method: 'POST', body: JSON.stringify(data) }, 45000);
  },

  dream: (
    prompt: string,
    attachments: any[] = [],
    options?: DreamJobPollOptions & { orientation?: Orientation },
  ) => {
    const controller = new AbortController();
    let remoteJobId: string | null = null;

    const cancelRemoteJob = () => {
      controller.abort();
      if (remoteJobId) {
        request(`/ai/dream/cancel/${remoteJobId}`, { method: 'POST' }).catch(() => {});
      }
    };

    const promise = new Promise(async (resolve, reject) => {
      try {
        const res = await request('/ai/dream', {
          method: 'POST',
          // orientation is required: the backend runs normalizeOrientation on it, so
          // omitting it silently builds every game portrait.
          body: JSON.stringify({
            prompt,
            attachments,
            orientation: normalizeOrientation(options?.orientation),
          }),
          signal: controller.signal,
        }, 300000);

        if (!res.jobId && res.htmlPreview) { resolve(res); return; }

        const jobId = res.jobId;
        remoteJobId = jobId || null;
        if (jobId) options?.onJobStarted?.(jobId);

        const interval = setInterval(async () => {
          if (controller.signal.aborted) { clearInterval(interval); reject(new Error('aborted')); return; }
          try {
            const statusRes = await request(`/ai/dream/status/${jobId}`);
            emitDreamJobProgress(statusRes, options);
            if (statusRes.status === 'complete') { clearInterval(interval); resolve(statusRes); }
            else if (statusRes.status === 'error') { clearInterval(interval); reject(new Error(statusRes.error || 'Unknown AI error')); }
            else if (statusRes.status === 'canceled') { clearInterval(interval); reject(new Error(statusRes.error || 'Cancelled')); }
          } catch (e) {}
        }, 2000);
        controller.signal.addEventListener('abort', () => clearInterval(interval));
      } catch (err) { reject(err); }
    });

    return { promise, cancel: () => controller.abort(), cancelRemote: cancelRemoteJob };
  },

  resumeDreamJob: (jobId: string, options?: Pick<DreamJobPollOptions, 'onJobProgress'>) => {
    const controller = new AbortController();
    const promise = new Promise(async (resolve, reject) => {
      try {
        const checkStatus = async () => {
          const statusRes = await request(`/ai/dream/status/${jobId}`);
          emitDreamJobProgress(statusRes, options);
          if (statusRes.status === 'complete') { resolve(statusRes); return true; }
          if (statusRes.status === 'error') { reject(new Error(statusRes.error || 'Unknown AI error')); return true; }
          if (statusRes.status === 'canceled') { reject(new Error(statusRes.error || 'Cancelled')); return true; }
          return false;
        };
        if (await checkStatus()) return;
        const interval = setInterval(async () => {
          if (controller.signal.aborted) { clearInterval(interval); reject(new Error('aborted')); return; }
          try { if (await checkStatus()) clearInterval(interval); } catch (e) {}
        }, 2000);
        controller.signal.addEventListener('abort', () => clearInterval(interval));
      } catch (err) { reject(err); }
    });
    return { promise, cancel: () => controller.abort() };
  },

  edit: (draftId: string, instructions: string, newAsset?: any, attachments: any[] = [], options?: DreamJobPollOptions) => {
    const controller = new AbortController();
    const promise = new Promise(async (resolve, reject) => {
      try {
        const res = await request('/ai/edit', {
          method: 'POST',
          body: JSON.stringify({ draftId, instructions, newAsset, attachments }),
          signal: controller.signal,
        }, 300000);
        if (!res.jobId && res.htmlPreview) { resolve(res); return; }
        const jobId = res.jobId;
        const interval = setInterval(async () => {
          if (controller.signal.aborted) { clearInterval(interval); reject(new Error('aborted')); return; }
          try {
            const statusRes = await request(`/ai/dream/status/${jobId}`);
            emitDreamJobProgress(statusRes, options);
            if (statusRes.status === 'complete') { clearInterval(interval); resolve(statusRes); }
            else if (statusRes.status === 'error') { clearInterval(interval); reject(new Error(statusRes.error || 'Unknown AI error')); }
            else if (statusRes.status === 'canceled') { clearInterval(interval); reject(new Error(statusRes.error || 'Cancelled')); }
          } catch (e) {}
        }, 2000);
        controller.signal.addEventListener('abort', () => clearInterval(interval));
      } catch (err) { reject(err); }
    });
    return { promise, cancel: () => controller.abort() };
  },

  generateAsset: async (prompt: string) => {
    return request('/ai/generate-asset', { method: 'POST', body: JSON.stringify({ prompt }) });
  },
  drafts: async () => request('/ai/drafts'),
  getDraft: async (draftId: string) => request(`/ai/drafts/${draftId}`),
  deleteDraft: async (draftId: string) => request(`/ai/drafts/${draftId}`, { method: 'DELETE' }),
  /**
   * Retry a job that died. The rebuild must keep the same shape as the job it
   * replaces, or a landscape build silently comes back portrait.
   */
  retryDreamJob: async (jobId: string, orientation?: Orientation) => {
    return request(`/ai/dream/retry/${jobId}`, {
      method: 'POST',
      body: JSON.stringify({ orientation: normalizeOrientation(orientation) }),
    });
  },

  publish: async (draftId: string, title?: string, privacy?: string, html?: string) => {
    // Publishing uploads the full game HTML — allow longer than the default.
    return request(
      `/ai/publish/${draftId}`,
      { method: 'POST', body: JSON.stringify({ title, privacy, html }) },
      60000,
    );
  },
  templates: async () => request('/ai/templates'),
  getTemplate: async (templateId: string) => request(`/ai/templates/${templateId}`),
};

// ─── Thumbnail Resolution (ported from mobile utils/thumbnails.ts) ───
export function resolveGameThumbnail(thumbnail?: string | null, _gameId?: string | null, _game?: any) {
  const value = thumbnail?.trim();
  if (value) {
    if (value.startsWith('http') || value.startsWith('data:')) return value;
    if (value.startsWith('/uploads/covers/') || value.startsWith('uploads/covers/')) {
      return `${API_ORIGIN}/${value.replace(/^\/+/, '')}`;
    }
    if (value.startsWith('/')) return `${API_ORIGIN}${value}`;
    if (value.startsWith('uploads/') || value.startsWith('covers/')) return `${API_ORIGIN}/${value}`;
    return `${GAMES_HOST}/${value.replace(/^\/+/, '')}`;
  }
  return '/app-assets/dream-forge-hero.png';
}

export function getThumbnailUrl(game: any) {
  if (!game) return '';
  return resolveGameThumbnail(game.thumbnail, game.id, game);
}

export function getGameUrl(game: any) {
  if (!game) return '';
  if (game.embedUrl) {
    const url = game.embedUrl.startsWith('/') ? `${API_ORIGIN}${game.embedUrl}` : game.embedUrl;
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}gd_sdk_referrer_url=${encodeURIComponent(GAMES_HOST)}`;
  }
  return `${GAMES_HOST}/${game.id}/`;
}

// ─── Blog posts & announcements ──────────────────────────────
export type Post = {
  id: string;
  slug: string;
  kind: 'blog' | 'announcement';
  title: string;
  excerpt?: string | null;
  coverImage?: string | null;
  /** Only present on GET /posts/:slug — the index omits it to keep cards light. */
  bodyMarkdown?: string | null;
  authorName?: string | null;
  authorAvatar?: string | null;
  categories: string[];
  publishedAt?: string | null;
  createdAt?: string | null;
};

export const posts = {
  list: async (options?: { category?: string; kind?: string; limit?: number }) => {
    const params = new URLSearchParams();
    if (options?.category) params.set('category', options.category);
    if (options?.kind) params.set('kind', options.kind);
    if (options?.limit) params.set('limit', String(options.limit));
    const qs = params.toString();
    return request(`/posts${qs ? `?${qs}` : ''}`);
  },
  get: async (slug: string) => request(`/posts/${encodeURIComponent(slug)}`),
};
