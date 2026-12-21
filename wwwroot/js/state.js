const listeners = new Set();

function readUrlState() {
  const p = new URLSearchParams(window.location.search);
  const bboxRaw = p.get('bbox');
  const bbox = bboxRaw ? bboxRaw.split(',').map(Number) : null;
  const hasExplicitVfs = p.has('vfs') || p.has('mode') || p.has('view');
  const rawMode = p.get('mode') || p.get('view') || 'dialog';
  return {
    host: p.get('host') === 'studio' ? 'studio' : 'raptor',
    // Starts on pure Raptor Host (06-1) unless deep-linked directly into VFS
    vfsOpen: p.get('vfs') === 'open' || (hasExplicitVfs && p.get('vfs') !== 'closed'),
    popoverOpen: false,
    mode: ['dialog', 'spatial', 'galaxy', 'ultra'].includes(rawMode) ? rawMode : 'dialog',
    ultraSubMode: p.get('ultra') === 'tactical' ? 'tactical' : 'chat', // 'chat' | 'tactical'
    path: p.get('path') ?? 'datasets/california-insurance',
    q: p.get('q') || '',
    ext: p.get('ext') || '',
    selected: p.get('sel') ? p.get('sel').split(',').filter(Boolean) : [],
    bbox: bbox && bbox.length === 4 && bbox.every(Number.isFinite) ? bbox : null,
    from: p.get('from') || '',
    to: p.get('to') || '',
    node: p.get('node') || 'datasets/california-insurance/ca_wildfire_risk_2026_q4.parquet',
    intent: p.get('intent') || 'Norfolk Port Congestion · 48h',
    theme: p.get('theme') === 'light' ? 'light' : 'dark',
    shape: ['semi-rounded', 'rounded', 'sharp'].includes(p.get('shape')) ? p.get('shape') : 'semi-rounded',
    attachedLayers: [
      { id: 'wildfire-loss', name: 'ca_wildfire_risk_2026_q4.parquet', color: '#ef4444', visible: true, bbox: [-118.10, 33.40, -115.80, 34.25] },
      { id: 'fire-perim', name: 'fire_perimeter_v4.geojson', color: '#f97316', visible: true, bbox: [-117.85, 33.50, -116.25, 34.05] }
    ]
  };
}

export const store = {
  state: readUrlState(),

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  set(patch, syncUrl = true) {
    this.state = { ...this.state, ...patch };
    document.documentElement.setAttribute('data-theme', this.state.theme);
    document.documentElement.setAttribute('data-shape', this.state.shape);
    if (syncUrl) this.writeUrl();
    for (const fn of listeners) fn(this.state);
  },

  getDeepLinkQuery() {
    const s = this.state;
    const p = new URLSearchParams();
    p.set('host', s.host);
    p.set('vfs', s.vfsOpen ? 'open' : 'closed');
    p.set('mode', s.mode);
    if (s.mode === 'ultra' && s.ultraSubMode === 'tactical') p.set('ultra', 'tactical');
    if (s.path) p.set('path', s.path);
    if (s.q) p.set('q', s.q);
    if (s.ext) p.set('ext', s.ext);
    if (s.selected.length) p.set('sel', s.selected.join(','));
    if (s.bbox) p.set('bbox', s.bbox.map((n) => Number(n.toFixed(2))).join(','));
    if (s.node && s.mode === 'galaxy') p.set('node', s.node);
    if (s.intent && s.ultraSubMode === 'tactical') p.set('intent', s.intent);
    return `?${p.toString()}`;
  },

  writeUrl() {
    const next = `${window.location.pathname}${this.getDeepLinkQuery()}`;
    window.history.replaceState(null, '', next);
  }
};

window.addEventListener('popstate', () => {
  store.set(readUrlState(), false);
});
