import { store } from './state.js';
import { iconSvg } from './icons.js';

let mapCam = { x: 0, y: 0, zoom: 1 };

export function attachToHost(file) {
  const layers = [...store.state.attachedLayers];
  if (!layers.some((l) => l.name === file.name || l.path === file.path)) {
    const palette = ['#0094d9', '#fff200', '#22c55e', '#866ae0', '#ef4444'];
    layers.unshift({
      id: `layer-${Date.now()}`,
      name: file.name,
      path: file.path,
      color: palette[layers.length % palette.length],
      visible: true,
      bbox: file.bbox || [-117.5, 33.6, -116.5, 34.0]
    });
    store.set({ attachedLayers: layers });
  }
}

function gaugeSvg(val, max = 100) {
  const pct = Math.max(0, Math.min(1, val / max));
  const r = 34;
  const circ = Math.PI * r;
  const dash = circ * pct;
  return `
    <svg width="88" height="48" viewBox="0 0 88 48" aria-hidden="true">
      <path d="M 10 44 A 34 34 0 0 1 78 44" fill="none" stroke="#e2e8f0" stroke-width="6" stroke-linecap="round"/>
      <path d="M 10 44 A 34 34 0 0 1 78 44" fill="none" stroke="#e11d48" stroke-width="6" stroke-linecap="round"
        stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}"/>
      <text x="8" y="47" font-size="8" fill="#64748b">0</text>
      <text x="72" y="47" font-size="8" fill="#64748b">100</text>
    </svg>
  `;
}

export function renderHost(container, onTogglePopover) {
  const s = store.state;
  const isRaptor = s.host === 'raptor';

  container.innerHTML = `
    <header class="raptor-topbar">
      <div class="raptor-brand">
        <span style="color:#0d2b45;display:inline-flex;">${iconSvg('layers', 18)}</span>
        <span>MAPLARGE</span>
        <span class="raptor-tab-pill">California Insurance</span>
      </div>
      <div style="display:flex;align-items:center;gap:12px;">
        <div class="host-switcher" role="group" aria-label="Host Switcher">
          <button class="host-switch-btn ${isRaptor ? 'active' : ''}" data-host="raptor" type="button">Raptor Geo</button>
          <button class="host-switch-btn ${!isRaptor ? 'active' : ''}" data-host="studio" type="button">Data Studio</button>
        </div>
        <span class="hds-tag hds-tag-blue">${s.attachedLayers.filter((l) => l.visible).length} Active Layers</span>
      </div>
    </header>

    <aside class="raptor-rail" aria-label="Raptor Left Toolbar">
      <div class="rail-stack">
        <button class="rail-ic-btn" title="Workspace Menu" type="button">${iconSvg('table', 16)}</button>
        <button class="rail-ic-btn" title="Search" type="button">${iconSvg('search', 16)}</button>
        <button class="rail-ic-btn" title="Add Layer" type="button">${iconSvg('plus', 16)}</button>
        <button class="rail-ic-btn" title="Spatial Filter" type="button">${iconSvg('mapPin', 16)}</button>
        <button class="rail-ic-btn" title="Semantic Graph" type="button">${iconSvg('graph', 16)}</button>
      </div>
      <div class="rail-stack">
        <button class="rail-ic-btn vfs-trigger ${s.vfsOpen || s.popoverOpen ? 'open' : ''}" id="rail-vfs-trigger" type="button" title="Enter MapLarge VFS">
          ${iconSvg('layers', 17)}
        </button>
      </div>
    </aside>

    <main class="raptor-main">
      <section class="raptor-kpi-strip" aria-label="California Insurance Risk KPIs">
        <div class="kpi-card"><div class="kpi-title">Building Count</div><div class="kpi-big">915k</div></div>
        <div class="kpi-card"><div class="kpi-title">Average Composite Risk Score</div><div class="kpi-gauge">${gaugeSvg(26.7)}<span class="kpi-gauge-val">26.7</span></div></div>
        <div class="kpi-card"><div class="kpi-title">Average Wildfire Risk Score</div><div class="kpi-gauge">${gaugeSvg(18)}<span class="kpi-gauge-val">18</span></div></div>
        <div class="kpi-card"><div class="kpi-title">Average Drought Risk Score</div><div class="kpi-gauge">${gaugeSvg(0.7)}<span class="kpi-gauge-val">0.7</span></div></div>
        <div class="kpi-card"><div class="kpi-title">Average Earthquake Risk Score</div><div class="kpi-gauge">${gaugeSvg(33.8)}<span class="kpi-gauge-val">33.8</span></div></div>
        <div class="kpi-card"><div class="kpi-title">Average Heat Wave Risk Score</div><div class="kpi-gauge">${gaugeSvg(9.8)}<span class="kpi-gauge-val">9.8</span></div></div>
        <div class="kpi-card"><div class="kpi-title">Average Landslide Risk Score</div><div class="kpi-gauge">${gaugeSvg(1.4)}<span class="kpi-gauge-val">1.4</span></div></div>
        <div class="kpi-card"><div class="kpi-title">Average Strong Wind Risk Score</div><div class="kpi-gauge">${gaugeSvg(7.5)}<span class="kpi-gauge-val">7.5</span></div></div>
      </section>

      <div class="raptor-map-wrap" id="raptor-map-wrap"></div>
    </main>
  `;

  container.querySelectorAll('[data-host]').forEach((b) => {
    b.addEventListener('click', () => store.set({ host: b.getAttribute('data-host') }));
  });
  container.querySelector('#rail-vfs-trigger').addEventListener('click', () => onTogglePopover());

  const wrap = container.querySelector('#raptor-map-wrap');
  if (!isRaptor) {
    wrap.innerHTML = `
      <div style="padding:20px;height:100%;overflow:auto;color:#0f172a;">
        <h3 style="margin:0 0 12px;">MapLarge Data Studio · Staged Datasets (${s.attachedLayers.length})</h3>
        <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
          <table class="vfs-table" style="color:#0f172a;">
            <thead><tr><th>Dataset</th><th>BBox</th><th>Status</th><th>Visible</th></tr></thead>
            <tbody>
              ${s.attachedLayers.map((l, idx) => `
                <tr>
                  <td><strong>${l.name}</strong></td>
                  <td class="mono">${l.bbox ? l.bbox.map((n) => n.toFixed(2)).join(', ') : 'Global'}</td>
                  <td><span class="hds-tag hds-tag-blue">Attached</span></td>
                  <td><input type="checkbox" data-host-layer="${idx}" ${l.visible ? 'checked' : ''} /></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    wrap.querySelectorAll('[data-host-layer]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const layers = [...store.state.attachedLayers];
        layers[Number(cb.getAttribute('data-host-layer'))].visible = cb.checked;
        store.set({ attachedLayers: layers });
      });
    });
    return;
  }

  wrap.innerHTML = `
    <canvas class="raptor-map-canvas" id="raptor-map-canvas"></canvas>
    <div class="raptor-zoom-box">
      <button id="raptor-z-in" type="button" title="Zoom In">+</button>
      <button id="raptor-z-out" type="button" title="Zoom Out">-</button>
      <button id="raptor-z-reset" type="button" title="Reset View">⌂</button>
    </div>
    <div class="raptor-legend">
      <strong>Wildfire Annual Loss Score</strong>
      <span>585 shapes</span>
      <span style="display:inline-flex;gap:3px;align-items:center;">
        <i style="width:12px;height:10px;background:#fed7aa;display:inline-block;"></i>
        <i style="width:12px;height:10px;background:#fb923c;display:inline-block;"></i>
        <i style="width:12px;height:10px;background:#ef4444;display:inline-block;"></i>
        <i style="width:12px;height:10px;background:#be185d;display:inline-block;"></i>
      </span>
      <span>Powered by MapLarge</span>
    </div>
  `;

  const canvas = wrap.querySelector('#raptor-map-canvas');
  let dragging = false;
  let last = { x: 0, y: 0 };

  const drawMap = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Light OpenStreetMap-style cartographic base (matches 06-1)
    ctx.fillStyle = '#e6ecee';
    ctx.fillRect(0, 0, rect.width, rect.height);

    const cx = rect.width * 0.5 + mapCam.x;
    const cy = rect.height * 0.5 + mapCam.y;
    const z = mapCam.zoom;

    // Ocean SW corner
    ctx.fillStyle = '#cfe4f2';
    ctx.beginPath();
    ctx.moveTo(0, rect.height * 0.48);
    ctx.lineTo(rect.width * 0.14, rect.height * 0.56);
    ctx.lineTo(rect.width * 0.34, rect.height * 0.85);
    ctx.lineTo(rect.width * 0.39, rect.height);
    ctx.lineTo(0, rect.height);
    ctx.closePath();
    ctx.fill();

    // Subtle terrain / county polygons
    const parcels = [
      { pts: [[-0.28, -0.35], [-0.08, -0.38], [0.02, -0.15], [-0.18, -0.05]], c: '#fed7aa' },
      { pts: [[-0.22, -0.25], [-0.06, -0.26], [-0.01, -0.04], [-0.16, 0.04]], c: '#fb923c' },
      { pts: [[-0.14, -0.18], [0.04, -0.20], [0.09, 0.02], [-0.09, 0.06]], c: '#ef4444' },
      { pts: [[-0.08, -0.04], [0.10, -0.08], [0.14, 0.14], [-0.03, 0.16]], c: '#db2777' },
      { pts: [[0.04, -0.18], [0.22, -0.12], [0.26, 0.10], [0.09, 0.08]], c: '#f97316' },
      { pts: [[0.10, 0.02], [0.32, -0.04], [0.38, 0.22], [0.14, 0.24]], c: '#fdba74' },
      { pts: [[-0.18, 0.05], [0.00, 0.07], [0.03, 0.28], [-0.12, 0.26]], c: '#ef4444' },
      { pts: [[-0.02, 0.15], [0.18, 0.12], [0.22, 0.34], [0.04, 0.35]], c: '#be185d' },
      { pts: [[-0.10, -0.30], [0.12, -0.34], [0.18, -0.16], [-0.02, -0.14]], c: '#fca5a5' },
      { pts: [[0.16, -0.22], [0.34, -0.18], [0.36, 0.02], [0.20, 0.00]], c: '#fed7aa' },
    ];

    for (const p of parcels) {
      ctx.fillStyle = p.c;
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      p.pts.forEach(([nx, ny], i) => {
        const px = cx + nx * rect.width * z;
        const py = cy + ny * rect.height * z;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Fine parcel micro-clusters
    for (let i = 0; i < 160; i++) {
      const rx = (((i * 73) % 100) / 100 - 0.5) * 0.55;
      const ry = (((i * 41) % 100) / 100 - 0.5) * 0.65;
      const px = cx + rx * rect.width * z;
      const py = cy + ry * rect.height * z;
      const colors = ['#ef4444', '#f97316', '#db2777', '#fb923c', '#be185d'];
      ctx.fillStyle = colors[i % colors.length];
      ctx.globalAlpha = 0.7;
      ctx.fillRect(px, py, 6 * z, 5 * z);
    }
    ctx.globalAlpha = 1;

    // Highway network lines
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.4;
    const roads = [
      [[-0.45, -0.22], [-0.15, -0.22], [0.08, -0.12], [0.38, -0.02]],
      [[-0.25, -0.45], [-0.18, -0.12], [-0.10, 0.22], [-0.04, 0.45]],
      [[-0.40, 0.12], [-0.12, 0.06], [0.16, 0.18], [0.42, 0.28]]
    ];
    for (const r of roads) {
      ctx.beginPath();
      r.forEach(([nx, ny], i) => {
        const px = cx + nx * rect.width * z;
        const py = cy + ny * rect.height * z;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // City Labels
    const cities = [
      ['Chino Hills', -0.29, -0.34],
      ['Riverside', -0.17, -0.30],
      ['Moreno Valley', -0.08, -0.28],
      ['Palm Springs', 0.16, -0.20],
      ['Indio', 0.29, -0.12],
      ['Oceanside', -0.15, 0.28],
      ['Escondido', -0.08, 0.30]
    ];
    ctx.font = '600 11px "Aktiv Grotesk", sans-serif';
    ctx.fillStyle = '#334155';
    for (const [name, nx, ny] of cities) {
      ctx.fillText(name, cx + nx * rect.width * z, cy + ny * rect.height * z);
    }

    // Highlight attached VFS layers on Raptor map
    store.state.attachedLayers.forEach((layer, idx) => {
      if (!layer.visible) return;
      const px = cx + (-0.08 + idx * 0.06) * rect.width * z;
      const py = cy + (-0.12 + idx * 0.05) * rect.height * z;
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(px - 28, py - 18, 56, 36);
      ctx.fillStyle = 'rgba(16, 19, 21, 0.86)';
      ctx.fillRect(px - 28, py - 34, Math.max(80, layer.name.length * 6), 16);
      ctx.fillStyle = '#f5fcff';
      ctx.font = '10px "Aktiv Grotesk", sans-serif';
      ctx.fillText(layer.name, px - 24, py - 23);
    });
  };

  wrap.querySelector('#raptor-z-in').addEventListener('click', () => { mapCam.zoom = Math.min(3, mapCam.zoom * 1.2); drawMap(); });
  wrap.querySelector('#raptor-z-out').addEventListener('click', () => { mapCam.zoom = Math.max(0.7, mapCam.zoom * 0.85); drawMap(); });
  wrap.querySelector('#raptor-z-reset').addEventListener('click', () => { mapCam = { x: 0, y: 0, zoom: 1 }; drawMap(); });

  canvas.addEventListener('mousedown', (e) => { dragging = true; last = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('mouseup', () => { dragging = false; });
  canvas.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    mapCam.x += e.clientX - last.x;
    mapCam.y += e.clientY - last.y;
    last = { x: e.clientX, y: e.clientY };
    drawMap();
  });

  requestAnimationFrame(drawMap);
}
