import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast, showDeleteConfirmModal } from '../modals.js';

let drawMode = true;
let daysBack = 30;
let userClearedBbox = false;
let bboxRectRatio = { x: 0.24, y: 0.27, w: 0.25, h: 0.23 };
let selectedSpatial = new Set();

function formatKindLabel(ext) {
  const map = { parquet: 'GeoParquet', geojson: 'GeoJSON', csv: 'F3 CSV', json: 'Schema', tif: 'GeoTIFF', ipynb: 'Notebook', md: 'SKILL.md' };
  return map[(ext || '').toLowerCase()] || (ext || 'FILE').toUpperCase();
}

export async function renderSpatialView(stage) {
  if (!store.state.bbox && !userClearedBbox) {
    store.state.bbox = [-122.4, 32.5, -115.1, 34.4];
  }
  const s = store.state;
  const fromDate = new Date(Date.now() - daysBack * 86400 * 1000).toISOString();
  const data = await api.spatial({ bbox: s.bbox, from: fromDate, q: s.q });
  const files = data.files || [];

  if (selectedSpatial.size === 0 && files.length > 0) {
    files.slice(0, 2).forEach((f) => selectedSpatial.add(f.path));
  }

  const bars = [3, 5, 4, 7, 6, 8, 5, 9, 12, 10, 14, 16];
  const activeBarCount = Math.max(2, Math.min(12, Math.ceil((daysBack / 30) * 12)));
  const startBar = Math.max(0, 12 - activeBarCount);

  stage.innerHTML = `
    <div class="m2-overlay">
      <canvas class="m2-draw-canvas ${drawMode ? '' : 'pan-only'}" id="m2-canvas"></canvas>

      <div class="m2-top-pill" role="toolbar" aria-label="Map Interaction Mode">
        <button class="m2-mode-btn ${!drawMode ? 'active' : ''}" id="m2-pan-btn" type="button">Pan / Inspect</button>
        <button class="m2-mode-btn ${drawMode ? 'active' : ''}" id="m2-draw-btn" type="button">${iconSvg('crosshair', 15)} Draw BBox</button>
        <button class="m2-clear-btn" id="m2-clear-btn" ${s.bbox ? '' : 'disabled'} type="button">${iconSvg('x', 13)} Clear</button>
      </div>

      ${s.bbox ? `
        <div class="m2-bbox-tag" id="m2-bbox-tag">
          BBox: [${s.bbox.map((n) => n.toFixed(1)).join(', ')}] · ${files.length} files
        </div>
      ` : ''}

      <aside class="m2-right-panel">
        <div style="display:flex;flex-direction:column;gap:0.625rem;">
          <div style="font-family:var(--font-family-code);font-size:0.75rem;color:#fff200;">
            FILES IN DRAWN BBOX (${selectedSpatial.size} SELECTED)
          </div>

          <div style="display:flex;flex-direction:column;gap:0.5rem;max-height:13.75rem;overflow-y:auto;">
            ${files.length === 0 ? `
              <div class="m2-file-card" style="color:#939698;font-size:0.75rem;">No datasets match current BBox &amp; window. Click Clear or drag a new BBox.</div>
            ` : files.slice(0, 6).map((f) => `
              <div class="m2-file-card ${selectedSpatial.has(f.path) ? 'selected' : ''}" data-m2-card="${f.path}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.375rem;">
                  <strong class="mono" style="font-size:0.75rem;color:#f5fcff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${f.name}</strong>
                  <button class="hds-btn hds-btn-ghost hds-btn-icon-sm" data-m2-del="${f.path}" title="Delete" type="button" style="color:#b8bec2;">${iconSvg('trash', 13)}</button>
                </div>
                <div class="mono" style="font-size:0.6875rem;color:#b8bec2;">${formatKindLabel(f.extension)} · ${formatBytes(f.sizeBytes)} · EPSG:4326</div>
              </div>
            `).join('')}
          </div>

          <!-- Always-Expanded Temporal Ingest Module (194:650) -->
          <div class="m2-temporal-card">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong class="mono" style="font-size:0.75rem;color:#fff200;">TEMPORAL INGEST</strong>
              <span class="mono" style="font-size:0.6875rem;color:#939698;">Last ${daysBack}d</span>
              <span class="mono" style="font-size:0.6875rem;color:#f5fcff;">${files.length} files</span>
            </div>

            <div style="display:flex;gap:0.375rem;align-items:center;">
              <select class="hds-select" id="m2-preset" style="height:1.75rem;font-size:0.6875rem;background:#101315;border-color:#4f5152;padding:0 0.5rem;">
                <option value="30" ${daysBack === 30 ? 'selected' : ''}>Preset 30d</option>
                <option value="7" ${daysBack === 7 ? 'selected' : ''}>Last 7 Days</option>
                <option value="2" ${daysBack === 2 ? 'selected' : ''}>Last 48 Hours</option>
              </select>
              <span class="mono" style="flex:1;height:1.75rem;background:#101315;border:1px solid #4f5152;border-radius:0.375rem;padding:0 0.5rem;font-size:0.6563rem;color:#f5fcff;display:inline-flex;align-items:center;justify-content:center;gap:0.3125rem;">
                ${iconSvg('calendar', 12)} 12/15/26 - 12/21/26
              </span>
              <button id="m2-reset-time" type="button" style="background:transparent;border:none;color:#f5fcff;font-size:0.6875rem;cursor:pointer;padding:0 0.25rem;">Reset</button>
            </div>

            <div class="m2-hist-wrap">
              <div class="m2-hist-readout">Dec 15 · ${files.length}</div>
              <div class="m2-hist">
                ${bars.map((h, i) => `
                  ${i === startBar ? '<div class="m2-hist-handle" title="Start handle"></div>' : ''}
                  <div class="m2-hist-bar ${i >= startBar ? 'active' : ''}" data-bar-days="${Math.max(2, Math.round(((12 - i) / 12) * 30))}" style="height:${Math.round(h * 2.5)}px"></div>
                  ${i === 11 ? '<div class="m2-hist-handle" title="End handle"></div>' : ''}
                `).join('')}
              </div>
              <div style="display:flex;justify-content:space-between;margin-top:0.375rem;font-size:0.625rem;color:#939698;">
                <span>Nov 1</span><span>Nov 15</span><span>Dec 1</span><span>Dec 18</span>
              </div>
            </div>

            <input type="range" id="m2-range" min="1" max="30" value="${daysBack}" style="accent-color:#0094d9;" />
          </div>
        </div>

        <button class="hds-btn hds-btn-primary" id="m2-attach-all" style="width:100%;" type="button">
          Attach ${selectedSpatial.size || files.length} Layers to View
        </button>
      </aside>
    </div>
  `;

  stage.querySelector('#m2-pan-btn').addEventListener('click', () => { drawMode = false; renderSpatialView(stage); });
  stage.querySelector('#m2-draw-btn').addEventListener('click', () => { drawMode = true; renderSpatialView(stage); });
  stage.querySelector('#m2-clear-btn').addEventListener('click', () => {
    userClearedBbox = true;
    selectedSpatial.clear();
    store.set({ bbox: null });
  });
  stage.querySelector('#m2-preset').addEventListener('change', (e) => { daysBack = Number(e.target.value); renderSpatialView(stage); });
  stage.querySelector('#m2-range').addEventListener('input', (e) => { daysBack = Number(e.target.value); });
  stage.querySelector('#m2-range').addEventListener('change', (e) => { daysBack = Number(e.target.value); renderSpatialView(stage); });
  stage.querySelector('#m2-reset-time').addEventListener('click', () => { daysBack = 30; renderSpatialView(stage); });

  stage.querySelectorAll('[data-bar-days]').forEach((b) => {
    b.addEventListener('click', () => {
      daysBack = Number(b.getAttribute('data-bar-days'));
      renderSpatialView(stage);
    });
  });

  stage.querySelectorAll('[data-m2-card]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-m2-del]')) return;
      const p = card.getAttribute('data-m2-card');
      if (selectedSpatial.has(p)) selectedSpatial.delete(p);
      else selectedSpatial.add(p);
      renderSpatialView(stage);
    });
  });

  stage.querySelector('#m2-attach-all').addEventListener('click', () => {
    const pick = selectedSpatial.size > 0
      ? files.filter((f) => selectedSpatial.has(f.path))
      : files.slice(0, 6);
    pick.forEach((f) => attachToHost(f));
    showToast(`Attached ${pick.length} layer(s) to Raptor View`, 'success');
  });

  stage.querySelectorAll('[data-m2-del]').forEach((b) => {
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const p = b.getAttribute('data-m2-del');
      const f = files.find((x) => x.path === p) || { path: p, sizeBytes: 0 };
      if (await showDeleteConfirmModal([f])) {
        await api.remove([p]);
        selectedSpatial.delete(p);
        showToast(`Deleted '${p}'`, 'success');
        renderSpatialView(stage);
      }
    });
  });

  // Single-BBox draw interaction over live Raptor map
  const canvas = stage.querySelector('#m2-canvas');
  const tagEl = stage.querySelector('#m2-bbox-tag');
  let dragStart = null;
  let dragCurr = null;

  const drawBbox = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const drawBox = (x, y, w, h) => {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 242, 0, 0.24)';
      ctx.strokeStyle = '#fff200';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
      if (tagEl) {
        tagEl.style.left = `${Math.max(8, x)}px`;
        tagEl.style.top = `${Math.max(46, y - 26)}px`;
      }
    };

    if (dragStart && dragCurr) {
      const rx = Math.min(dragStart.x, dragCurr.x);
      const ry = Math.min(dragStart.y, dragCurr.y);
      const rw = Math.abs(dragCurr.x - dragStart.x);
      const rh = Math.abs(dragCurr.y - dragStart.y);
      drawBox(rx, ry, rw, rh);
    } else if (store.state.bbox) {
      drawBox(
        rect.width * bboxRectRatio.x,
        rect.height * bboxRectRatio.y,
        rect.width * bboxRectRatio.w,
        rect.height * bboxRectRatio.h
      );
    }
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
    drawBbox();
  });
  const finishDrag = () => {
    if (!dragStart || !dragCurr) return;
    const rect = canvas.getBoundingClientRect();
    const dx = Math.abs(dragCurr.x - dragStart.x);
    const dy = Math.abs(dragCurr.y - dragStart.y);
    if (dx > 16 && dy > 16 && rect.width > 0 && rect.height > 0) {
      const rx = Math.min(dragStart.x, dragCurr.x);
      const ry = Math.min(dragStart.y, dragCurr.y);
      bboxRectRatio = {
        x: rx / rect.width,
        y: ry / rect.height,
        w: dx / rect.width,
        h: dy / rect.height
      };
      userClearedBbox = false;
      dragStart = null;
      dragCurr = null;
      store.set({ bbox: [-122.4, 32.5, -115.1, 34.4] });
    } else {
      dragStart = null;
      dragCurr = null;
      drawBbox();
    }
  };
  canvas.addEventListener('mouseup', finishDrag);
  window.addEventListener('mouseup', finishDrag, { once: true });

  requestAnimationFrame(drawBbox);
}
