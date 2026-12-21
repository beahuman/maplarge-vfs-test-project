import { store } from './state.js';
import { iconSvg, hydrateIcons } from './icons.js';

let mapPan = { x: 0, y: 0, zoom: 1 };
let cursorLatLon = { lat: 36.85, lon: -76.29 };

export function attachToHost(file) {
  const layers = [...store.state.attachedLayers];
  if (!layers.some((l) => l.name === file.name || l.name === file.path)) {
    const palette = ['#fff200', '#0094d9', '#22c55e', '#866ae0', '#f97316'];
    layers.unshift({
      id: `layer-${Date.now()}`,
      name: file.name,
      path: file.path,
      color: palette[layers.length % palette.length],
      visible: true,
      bbox: file.bbox || [-76.5, 36.7, -76.1, 37.1]
    });
    store.set({ attachedLayers: layers });
  }
}

export function renderHost(container, onOpenVfs) {
  const s = store.state;
  const isRaptor = s.host === 'raptor';

  container.innerHTML = `
    <header class="host-topbar">
      <div class="host-topbar-left">
        <div class="host-logo">
          <span class="host-logo-dot"></span>
          <span>${isRaptor ? 'MapLarge Raptor' : 'MapLarge Data Studio'}</span>
        </div>
        <div class="host-switcher" role="group" aria-label="Mock Host Switcher">
          <button class="host-switch-btn ${isRaptor ? 'active' : ''}" data-host="raptor" type="button">Raptor Geo</button>
          <button class="host-switch-btn ${!isRaptor ? 'active' : ''}" data-host="studio" type="button">Data Studio</button>
        </div>
      </div>
      <div class="host-topbar-right">
        <span class="hds-tag hds-tag-accent">${s.attachedLayers.filter((l) => l.visible).length} Active Layer(s)</span>
        <button class="hds-btn hds-btn-primary hds-btn-sm" id="host-launch-vfs-top" type="button">
          ${iconSvg('layers', 14)}
          <span>Open VFS</span>
        </button>
      </div>
    </header>
    <div class="host-body">
      <aside class="host-left-rail" aria-label="Host Toolbar">
        <button class="rail-btn vfs-launcher" id="host-launch-vfs" type="button" title="Launch MapLarge VFS">
          ${iconSvg('layers', 18)}
        </button>
        <button class="rail-btn" id="host-zoom-reset" type="button" title="Reset Host View">
          ${iconSvg('mapPin', 18)}
        </button>
        <button class="rail-btn" id="host-open-ultra" type="button" title="Launch Mappy Agent">
          ${iconSvg('sparkle', 18)}
        </button>
      </aside>
      <div class="host-viewport" id="host-viewport"></div>
    </div>
  `;

  container.querySelectorAll('[data-host]').forEach((btn) => {
    btn.addEventListener('click', () => store.set({ host: btn.getAttribute('data-host') }));
  });
  container.querySelector('#host-launch-vfs').addEventListener('click', () => onOpenVfs());
  container.querySelector('#host-launch-vfs-top').addEventListener('click', () => onOpenVfs());
  container.querySelector('#host-open-ultra').addEventListener('click', () => {
    store.set({ vfsOpen: true, mode: 'ultra', onboarded: true });
  });
  container.querySelector('#host-zoom-reset').addEventListener('click', () => {
    mapPan = { x: 0, y: 0, zoom: 1 };
    renderHostViewport(container.querySelector('#host-viewport'));
  });

  renderHostViewport(container.querySelector('#host-viewport'));
  hydrateIcons(container);
}

function renderHostViewport(viewport) {
  const s = store.state;
  if (s.host === 'studio') {
    viewport.innerHTML = `
      <div class="studio-view">
        <div class="studio-kpis">
          <div class="studio-kpi"><div class="studio-kpi-label">Staged Datasets</div><div class="studio-kpi-val">${s.attachedLayers.length}</div></div>
          <div class="studio-kpi"><div class="studio-kpi-label">GeoParquet Rows</div><div class="studio-kpi-val">14.8M</div></div>
          <div class="studio-kpi"><div class="studio-kpi-label">Active Host Mode</div><div class="studio-kpi-val">Data Studio</div></div>
          <div class="studio-kpi"><div class="studio-kpi-label">CRS Projection</div><div class="studio-kpi-val">EPSG:4326</div></div>
        </div>
        <div class="table-wrap" style="border:1px solid var(--border-subtle);border-radius:var(--shape-card);background:var(--surface-default)">
          <table class="vfs-table">
            <thead><tr><th>Staged Dataset</th><th>Bounding Box</th><th>Status</th><th>Visible</th></tr></thead>
            <tbody>
              ${s.attachedLayers.map((l, idx) => `
                <tr>
                  <td><strong>${l.name}</strong></td>
                  <td class="mono">${l.bbox ? l.bbox.map((n) => n.toFixed(2)).join(', ') : 'Global'}</td>
                  <td><span class="hds-tag hds-tag-success">Attached</span></td>
                  <td><input type="checkbox" data-toggle-layer="${idx}" ${l.visible ? 'checked' : ''} /></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    viewport.querySelectorAll('[data-toggle-layer]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const layers = [...store.state.attachedLayers];
        const i = Number(cb.getAttribute('data-toggle-layer'));
        layers[i] = { ...layers[i], visible: cb.checked };
        store.set({ attachedLayers: layers });
      });
    });
    return;
  }

  viewport.innerHTML = `
    <canvas class="host-canvas" id="raptor-canvas"></canvas>
    <div class="host-hud">
      <div class="host-hud-title">
        <span>Raptor Layer Stack</span>
        <span class="hds-tag">WebGL2 Sim</span>
      </div>
      ${s.attachedLayers.map((l, idx) => `
        <label class="host-layer-row">
          <span style="display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
            <span style="width:8px;height:8px;border-radius:50%;background:${l.color};flex-shrink:0"></span>
            <span style="overflow:hidden;text-overflow:ellipsis">${l.name}</span>
          </span>
          <input type="checkbox" data-toggle-layer="${idx}" ${l.visible ? 'checked' : ''} />
        </label>
      `).join('')}
    </div>
    <div class="host-coords" id="host-coords">LAT ${cursorLatLon.lat.toFixed(4)}  LON ${cursorLatLon.lon.toFixed(4)}  |  ZOOM ${mapPan.zoom.toFixed(1)}x</div>
  `;

  viewport.querySelectorAll('[data-toggle-layer]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const layers = [...store.state.attachedLayers];
      const i = Number(cb.getAttribute('data-toggle-layer'));
      layers[i] = { ...layers[i], visible: cb.checked };
      store.set({ attachedLayers: layers });
    });
  });

  const canvas = viewport.querySelector('#raptor-canvas');
  const coordsEl = viewport.querySelector('#host-coords');
  let dragging = false;
  let last = { x: 0, y: 0 };

  const draw = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isLight = store.state.theme === 'light';
    ctx.fillStyle = isLight ? '#e8f1f5' : '#071017';
    ctx.fillRect(0, 0, rect.width, rect.height);

    // Tactical graticule grid
    ctx.strokeStyle = isLight ? 'rgba(0, 88, 129, 0.12)' : 'rgba(0, 148, 217, 0.12)';
    ctx.lineWidth = 1;
    const step = 48 * mapPan.zoom;
    const ox = ((mapPan.x % step) + step) % step;
    const oy = ((mapPan.y % step) + step) % step;
    for (let x = ox; x < rect.width; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, rect.height); ctx.stroke();
    }
    for (let y = oy; y < rect.height; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(rect.width, y); ctx.stroke();
    }

    const project = (lon, lat) => {
      const x = ((lon + 180) / 360) * rect.width * mapPan.zoom + mapPan.x;
      const y = ((90 - lat) / 180) * rect.height * mapPan.zoom + mapPan.y;
      return [x, y];
    };

    // Draw stylized continents & corridors
    ctx.strokeStyle = isLight ? 'rgba(8, 16, 20, 0.18)' : 'rgba(125, 200, 236, 0.2)';
    ctx.lineWidth = 1.2;
    const corridors = [
      [[-125, 48], [-120, 34], [-97, 26], [-81, 25], [-76, 37], [-70, 42], [-66, 45]],
      [[-10, 36], [0, 51], [10, 55], [25, 40], [36, 32], [56, 26], [62, 25]]
    ];
    for (const poly of corridors) {
      ctx.beginPath();
      poly.forEach(([lon, lat], i) => {
        const [px, py] = project(lon, lat);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Draw attached layers
    for (const layer of store.state.attachedLayers) {
      if (!layer.visible || !layer.bbox) continue;
      const [minLon, minLat, maxLon, maxLat] = layer.bbox;
      const [x1, y2] = project(minLon, minLat);
      const [x2, y1] = project(maxLon, maxLat);
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;

      ctx.fillStyle = layer.color + '28';
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = 2;
      ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.max(18, Math.abs(x2 - x1)), Math.max(14, Math.abs(y2 - y1)));
      ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.max(18, Math.abs(x2 - x1)), Math.max(14, Math.abs(y2 - y1)));

      ctx.fillStyle = layer.color;
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '11px "Aktiv Grotesk", sans-serif';
      ctx.fillStyle = isLight ? '#081014' : '#f5fcff';
      ctx.fillText(layer.name, cx + 8, cy + 4);
    }
  };

  canvas.addEventListener('mousedown', (e) => { dragging = true; last = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('mouseup', () => { dragging = false; });
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const lon = ((e.clientX - rect.left - mapPan.x) / (rect.width * mapPan.zoom)) * 360 - 180;
    const lat = 90 - ((e.clientY - rect.top - mapPan.y) / (rect.height * mapPan.zoom)) * 180;
    cursorLatLon = { lat, lon };
    coordsEl.textContent = `LAT ${lat.toFixed(4)}  LON ${lon.toFixed(4)}  |  ZOOM ${mapPan.zoom.toFixed(1)}x`;
    if (dragging) {
      mapPan.x += e.clientX - last.x;
      mapPan.y += e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY };
      draw();
    }
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    mapPan.zoom = Math.max(0.7, Math.min(8, mapPan.zoom * factor));
    draw();
  }, { passive: false });

  requestAnimationFrame(draw);
}
