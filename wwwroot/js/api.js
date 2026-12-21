async function request(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}

export const api = {
  browse: (path = '') => request(`/api/files?path=${encodeURIComponent(path)}`),
  search: (path = '', q = '', ext = '') =>
    request(`/api/files/search?path=${encodeURIComponent(path)}&q=${encodeURIComponent(q)}&ext=${encodeURIComponent(ext)}`),
  tree: () => request('/api/files/tree'),
  preview: (path) => request(`/api/files/preview?path=${encodeURIComponent(path)}`),
  spatial: ({ bbox, from, to, q } = {}) => {
    const p = new URLSearchParams();
    if (bbox && bbox.length === 4) {
      p.set('minLon', bbox[0]); p.set('minLat', bbox[1]);
      p.set('maxLon', bbox[2]); p.set('maxLat', bbox[3]);
    }
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (q) p.set('q', q);
    return request(`/api/files/spatial?${p.toString()}`);
  },
  graph: () => request('/api/files/graph'),
  upload: async (path, fileList) => {
    const fd = new FormData();
    for (const f of fileList) fd.append('files', f);
    return request(`/api/files/upload?path=${encodeURIComponent(path)}`, { method: 'POST', body: fd });
  },
  downloadUrl: (path) => `/api/files/download?path=${encodeURIComponent(path)}`,
  createFolder: (path, name) =>
    request(`/api/files/folder?path=${encodeURIComponent(path)}&name=${encodeURIComponent(name)}`, { method: 'POST' }),
  rename: (path, newName) =>
    request('/api/files/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, newName })
    }),
  move: (paths, destinationFolder, overwrite = false) =>
    request('/api/files/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths, destinationFolder, overwrite })
    }),
  copy: (paths, destinationFolder, overwrite = false) =>
    request('/api/files/copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths, destinationFolder, overwrite })
    }),
  remove: (paths) =>
    request('/api/files', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths })
    }),
  plan: (prompt, currentPath = '', selectedPaths = []) =>
    request('/api/files/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, currentPath, selectedPaths })
    }),
  executePlan: (operations) =>
    request('/api/files/plan/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operations })
    }),
  chat: (prompt, host = 'raptor', currentPath = '', selectedPaths = []) =>
    request('/api/files/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, host, currentPath, selectedPaths })
    })
};
