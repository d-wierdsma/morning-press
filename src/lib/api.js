async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getHealth: () => request('/api/health'),
  getLatestEdition: () => request('/api/editions/latest'),
  getEditions: () => request('/api/editions'),
  getEdition: (date) => request(`/api/editions/${encodeURIComponent(date)}`),
  getGenerationStatus: () => request('/api/editions/status'),
  generateEdition: () => request('/api/editions/generate', { method: 'POST' }),
  getReaderArticle: (story) => {
    const params = new URLSearchParams({
      url: story.url || '',
      title: story.title || '',
      source: story.source || '',
      author: story.author || '',
      summary: story.summary || '',
    });
    return request(`/api/reader?${params.toString()}`);
  },
  getEpubDownloadUrl: (date) => `/api/editions/${encodeURIComponent(date)}/epub`,
  sendToKindle: (date) => request(`/api/editions/${encodeURIComponent(date)}/kindle`, { method: 'POST' }),
  testKindleSmtp: () => request('/api/kindle/test', { method: 'POST' }),
  getSaved: () => request('/api/saved'),
  saveStory: (story) => request('/api/saved', { method: 'POST', body: JSON.stringify({ story }) }),
  removeSaved: (id) => request(`/api/saved/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  sendFeedback: (payload) => request('/api/feedback', { method: 'POST', body: JSON.stringify(payload) }),
  getConfig: () => request('/api/config'),
  updateConfig: (config) => request('/api/config', { method: 'PUT', body: JSON.stringify(config) }),
  resetEditorialDefaults: () => request('/api/config/reset-editorial', { method: 'POST' }),
};

export function formatPaperDate(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatRelativeTime(isoStr) {
  if (!isoStr) return '';
  const diffMs = Date.now() - Date.parse(isoStr);
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
