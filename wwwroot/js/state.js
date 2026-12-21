const listeners = new Set();

function readUrlState() {
  const p = new URLSearchParams(window.location.search);
  const bboxRaw = p.get('bbox');
  const bbox = bboxRaw ? bboxRaw.split(',').map(Number) : null;
  return {
    host: p.get('host') === 'studio' ? 'studio' : 'raptor',
    vfsOpen: p.get('vfs') !== 'closed',
    mode: ['dialog', 'spatial', 'galaxy', 'ultra'].includes(p.get('mode')) ? p.get('mode') : 'dialog',
    path: p.get('path') || '',
    q: p.get('q') || '',
    ext: p.get('ext') || '',
    selected: p.get('sel') ? p.get('sel').split(',').filter(Boolean) : [],
    bbox: bbox && bbox.length === 4 && bbox.every(Number.isFinite) ? bbox : null,
    from: p.get('from') || '',
    to: p.get('to') || '',
    node: p.get('node') || '',
    theme: p.get('theme') === 'light' ? 'light' : 'dark',
    shape: ['semi-rounded', 'rounded', 'sharp'].includes(p.get('shape')) ? p.get('shape') : 'semi-rounded',
    onboarded: p.has('mode') || p.get('vfs') === 'closed' || localStorage.getItem('vfs_onboarded') === '1',
    attachedLayers: [
      { id: 'raptor-maritime-watch', name: 'norfolk_terminal_ais.geojson', color: '#0094d9', visible: true, bbox: [-76.42, 36.80, -76.22, 36.96] },
      { id: 'raptor-adsb-corridor', name: 'east_coast_adsb_tracks.geojson', color: '#22c55e', visible: true, bbox: [-77.50, 36.40, -73.80, 40.90] }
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

  writeUrl() {
    const s = this.state;
    const p = new URLSearchParams();
    p.set('host', s.host);
    p.set('vfs', s.vfsOpen ? 'open' : 'closed');
    p.set('mode', s.mode);
    if (s.path) p.set('path', s.path);
    if (s.q) p.set('q', s.q);
    if (s.ext) p.set('ext', s.ext);
    if (s.selected.length) p.set('sel', s.selected.join(','));
    if (s.bbox) p.set('bbox', s.bbox.map((n) => Number(n.toFixed(2))).join(','));
    if (s.from) p.set('from', s.from);
    if (s.to) p.set('to', s.to);
    if (s.node) p.set('node', s.node);
    p.set('theme', s.theme);
    p.set('shape', s.shape);
    const next = `${window.location.pathname}?${p.toString()}`;
    window.history.replaceState(null, '', next);
  }
};

window.addEventListener('popstate', () => {
  store.set(readUrlState(), false);
});
