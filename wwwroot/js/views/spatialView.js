import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast, showPreviewModal } from '../modals.js';

let drawMode = true;
let daysBack = 30;

export async function renderSpatialView(stage) {
  const s = store.state;
  const fromDate = new Date(Date.now() - daysBack * 86400 * 1000).toISOString();
  const data = await api.spatial({ bbox: s.bbox, from: fromDate, q: s.q });
  const files = data.files || [];

  stage.innerHTML = `
    <div class="spatial-layout">
      <div class="spatial-map-wrap">
        <canvas class="spatial-canvas" id="spatial-canvas"></canvas>
        <div class="spatial-map-toolbar">
          <button class="hds-btn hds-btn-sm ${drawMode ? 'hds-btn-primary' : 'hds-btn-outline'}" id="sp-draw-toggle" type="button">
            ${iconSvg('bbox', 14)} Draw BBox
          </button>
          <span class="mono" style="font-size:11px;">
            ${s.bbox ? `[${s.bbox.map((n) => n.toFixed(1)).join(', ')}]` : 'Global Extent (drag on map to filter)'}
          </span>
          ${s.bbox ? `<button class="hds-btn hds-btn-ghost hds-btn-sm" id="sp-clear-bbox" type="button">Clear</button>` : ''}
        </div>
      </div>

      <aside class="spatial-panel">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <strong>Geo-Temporal Results</strong>
          <div style="display:flex;gap:6px;">
            <span class="hds-tag">${files.length} files</span>
            <span class="hds-tag">Last ${daysBack}d</span>
          </div>
        </div>

        <input class="hds-input" id="sp-search" placeholder="Filter spatial datasets…" value="${s.q.replace(/"/g, '&quot;')}" />

        <!-- Always-Expanded Temporal Ingest Scrub -->
        <div class="temporal-box">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;">
            <strong>Temporal Ingest Scrub</strong>
            <span class="mono">Last ${daysBack} day(s)</span>
          </div>
          <div class="histogram-bars">
            ${[4, 7, 3, 9, 12, 6, 8, 14, 10, 5, 11, 16].map((h, i) => `
              <div class="histogram-bar" style="height:${h * 2}px;opacity:${i >= 12 - Math.ceil(daysBack / 3) ? 0.9 : 0.2}"></div>
            `).join('')}
          </div>
          <input type="range" id="sp-days-range" min="1" max="30" value="${daysBack}" />
          <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--content-tertiary);">
            <span>1d ago</span><span>15d ago</span><span>30d ago</span>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;">
          ${files.length === 0 ? `<div style="padding:24px;text-align:center;color:var(--content-secondary);font-size:12px;">No datasets inside this bounding box & time window.</div>` : files.map((f) => `
            <div class="spatial-result-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${f.name}</strong>
                <span class="hds-tag">${(f.extension || 'file').toUpperCase()}</span>
              </div>
              <div class="mono" style="font-size:11px;color:var(--content-tertiary);">
                ${f.bbox ? `BBox: [${f.bbox.map((n) => n.toFixed(2)).join(', ')}]` : 'Non-spatial metadata'} · ${formatBytes(f.sizeBytes)}
              </div>
              <div style="display:flex;gap:6px;margin-top:2px;">
                <button class="hds-btn hds-btn-priority hds-btn-sm" data-sp-attach="${f.path}" type="button">${iconSvg('layers', 13)} Attach to Raptor</button>
                <button class="hds-btn hds-btn-outline hds-btn-sm" data-sp-preview="${f.path}" type="button">${iconSvg('eye', 13)} Preview</button>
              </div>
            </div>
          `).join('')}
        </div>
      </aside>
    </div>
  `;

  stage.querySelector('#sp-draw-toggle').addEventListener('click', () => {
    drawMode = !drawMode;
    renderSpatialView(stage);
  });
  stage.querySelector('#sp-clear-bbox')?.addEventListener('click', () => store.set({ bbox: null }));

  let t = null;
  const spSearch = stage.querySelector('#sp-search');
  spSearch.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => store.set({ q: spSearch.value.trim() }), 220);
  });

  const range = stage.querySelector('#sp-days-range');
  range.addEventListener('change', () => {
    daysBack = Number(range.value);
    renderSpatialView(stage);
  });

  stage.querySelectorAll('[data-sp-attach]').forEach((b) => {
    b.addEventListener('click', () => {
      const f = files.find((x) => x.path === b.getAttribute('data-sp-attach'));
      if (f) { attachToHost(f); showToast(`Attached '${f.name}' to Host View`, 'success'); }
    });
  });
  stage.querySelectorAll('[data-sp-preview]').forEach((b) => {
    b.addEventListener('click', () => showPreviewModal(b.getAttribute('data-sp-preview')));
  });

  // Render interactive spatial canvas with single BBox draw
  const canvas = stage.querySelector('#spatial-canvas');
  let dragStart = null;
  let dragCurr = null;

  const draw = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = store.state.theme === 'light' ? '#eef5f8' : '#081118';
    ctx.fillRect(0, 0, rect.width, rect.height);

    ctx.strokeStyle = 'rgba(0, 148, 217, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x < rect.width; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, rect.height); ctx.stroke(); }
    for (let y = 0; y < rect.height; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(rect.width, y); ctx.stroke(); }

    const toPx = (lon, lat) => [((lon + 180) / 360) * rect.width, ((90 - lat) / 180) * rect.height];
    const toLonLat = (x, y) => [(x / rect.width) * 360 - 180, 90 - (y / rect.height) * 180];

    for (const f of files) {
      if (!f.bbox) continue;
      const [x1, y2] = toPx(f.bbox[0], f.bbox[1]);
      const [x2, y1] = toPx(f.bbox[2], f.bbox[3]);
      ctx.fillStyle = 'rgba(0, 148, 217, 0.22)';
      ctx.strokeStyle = '#0094d9';
      ctx.lineWidth = 1.5;
      const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
      const rw = Math.max(12, Math.abs(x2 - x1)), rh = Math.max(12, Math.abs(y2 - y1));
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = '#fff200';
      ctx.beginPath(); ctx.arc(rx + rw / 2, ry + rh / 2, 3.5, 0, Math.PI * 2); ctx.fill();
    }

    if (store.state.bbox) {
      const [x1, y2] = toPx(store.state.bbox[0], store.state.bbox[1]);
      const [x2, y1] = toPx(store.state.bbox[2], store.state.bbox[3]);
      ctx.fillStyle = 'rgba(255, 242, 0, 0.14)';
      ctx.strokeStyle = '#fff200';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      ctx.setLineDash([]);
    }

    if (dragStart && dragCurr) {
      ctx.strokeStyle = '#fff200';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        Math.min(dragStart.x, dragCurr.x),
        Math.min(dragStart.y, dragCurr.y),
        Math.abs(dragCurr.x - dragStart.x),
        Math.abs(dragCurr.y - dragStart.y)
      );
    }

    canvas._toLonLat = toLonLat;
  };

  canvas.addEventListener('mousedown', (e) => {
    if (!drawMode) return;
    const rect = canvas.getBoundingClientRect();
    dragStart = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    dragCurr = dragStart;
  });
  canvas.addEventListener('mousemove', (e) => {
    if (!dragStart) return;
    const rect = canvas.getBoundingClientRect();
    dragCurr = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    draw();
  });
  window.addEventListener('mouseup', () => {
    if (!dragStart || !dragCurr) return;
    const dx = Math.abs(dragCurr.x - dragStart.x);
    const dy = Math.abs(dragCurr.y - dragStart.y);
    if (dx > 10 && dy > 10 && canvas._toLonLat) {
      const [lon1, lat1] = canvas._toLonLat(Math.min(dragStart.x, dragCurr.x), Math.max(dragStart.y, dragCurr.y));
      const [lon2, lat2] = canvas._toLonLat(Math.max(dragStart.x, dragCurr.x), Math.min(dragStart.y, dragCurr.y));
      dragStart = null; dragCurr = null;
      store.set({ bbox: [lon1, lat1, lon2, lat2] });
      return;
    }
    dragStart = null; dragCurr = null;
    draw();
  }, { once: true });

  requestAnimationFrame(draw);
}
