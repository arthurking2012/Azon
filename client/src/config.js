const rawApiUrl = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const rawWsUrl = (import.meta.env.VITE_WS_URL || rawApiUrl || '').replace(/\/+$/, '');

export const API_BASE = rawApiUrl;
export const WS_BASE = rawWsUrl || undefined;

export function resolveAssetUrl(url) {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  if (url.startsWith('/uploads/')) {
    return `${API_BASE}${url}`;
  }
  if (url.startsWith('/avatars/')) {
    const base = import.meta.env.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    return `${normalizedBase}${url.slice(1)}`;
  }
  return url;
}
