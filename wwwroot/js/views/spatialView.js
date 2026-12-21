import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast, showDeleteConfirmModal } from '../modals.js';

let drawMode = true;
let daysBack = 30;

export async function renderSpatialView(stage) {
  const s = store.state;
  const fromDate = new Date(Date.now() - daysBack * 86400 * 1000).toISOString();
  const data = await api.spatial({ bbox: s.bbox, from: fromDate, q: s.q });
  const files = data.files || [];

  stage.innerHTML = `
    <div class="m2-overlay">
      <canvas class="m2-draw-canvas ${drawMode ? '' : 'pan-only'}" id="m2-canvas"></canvas>

      <div class="m2-top-pill">
        <button class="hds-btn hds-btn-sm ${!drawMode ? 'hds-btn-primary' : 'hds-btn-ghost'}" id="m2-pan-btn" type="button">Pan / Inspect</button>
        <button class="hds-btn hds-btn-sm ${drawMode ? 'hds-btn-primary' : 'hds-btn-outline'}" id="m2-draw-btn" type="button">${iconSvg('bbox', 13)} Draw BBox</button>
        <button class="hds-btn hds-btn-ghost hds-btn-sm" id="m2-clear-btn" ${s.bbox ? '' : 'disabled'} type="button">× Clear</button>
      </div>

      ${s.bbox ? `
        <div class="m2-bbox-tag" id="m2-bbox-tag" style="left:210px;top:92px;">
          BBox: ${s.bbox.map((n) => n.toFixed(1)).join(', ')} · ${files.length} files
        </div>
      ` : ''}

      <aside class="m2-right-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:11.5px;letter-spacing:0.06em;color:#b8bec2;">FILES IN DRAWN BBOX (${files.length})</strong>
          <span class="hds-tag">EPSG:4326</span>
        </div>

        <div style="display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto;">
          ${files.slice(0, 6).map((f) => `
            <div class="m2-file-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${f.name}</strong>
                <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" data-m2-del="${f.path}" title="Delete" type="button" style="color:#fca5a5;">${iconSvg('trash', 12)}</button>
              </div>
              <div class="mono" style="font-size:11px;color:#939698;">${(f.extension || 'file').toUpperCase()} · ${formatBytes(f.sizeBytes)} · EPSG:4326</div>
            </div>
          `).join('')}
        </div>

        <!-- Always-Expanded Temporal Ingest Scrub (06-3) -->
        <div class="m2-temporal-card">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
            <strong style="color:#fff200;">TEMPORAL INGEST</strong>
            <span class="mono" style="color:#b8bec2;">Last ${daysBack}d · ${files.length} files</span>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <select class="hds-select" id="m2-preset" style="height:26px;font-size:11px;">
              <option value="30" ${daysBack === 30 ? 'selected' : ''}>Last 30 Days</option>
              <option value="7" ${daysBack === 7 ? 'selected' : ''}>Last 7 Days</option>
              <option value="2" ${daysBack === 2 ? 'selected' : ''}>Last 48 Hours</option>
            </select>
            <span class="hds-tag" style="flex:1;justify-content:center;">Dec 2026 Window</span>
            <button class="hds-btn hds-btn-ghost hds-btn-sm" id="m2-reset-time" type="button">Reset</button>
          </div>
          <div class="m2-hist">
            ${[3, 5, 4, 7, 6, 8, 5, 9, 12, 10, 14, 16].map((h, i) => `
              <div class="m2-hist-bar ${i >= 12 - Math.ceil(daysBack / 3) ? 'active' : ''}" style="height:${h * 2.4}px"></div>
            `).join('')}
          </div>
          <input type="range" id="m2-range" min="1" max="30" value="${daysBack}" />
        </div>

        <button class="hds-btn hds-btn-primary" id="m2-attach-all" style="width:100%;margin-top:auto;" type="button">
          Attach ${Math.min(files.length, 6)} Layers to View
        </button>
      </aside>
    </div>
  `;

  stage.querySelector('#m2-pan-btn').addEventListener('click', () => { drawMode = false; renderSpatialView(stage); });
  stage.querySelector('#m2-draw-btn').addEventListener('click', () => { drawMode = true; renderSpatialView(stage); });
  stage.querySelector('#m2-clear-btn').addEventListener('click', () => store.set({ bbox: null }));
  stage.querySelector('#m2-preset').addEventListener('change', (e) => { daysBack = Number(e.target.value); renderSpatialView(stage); });
  stage.querySelector('#m2-range').addEventListener('change', (e) => { daysBack = Number(e.target.value); renderSpatialView(stage); });
  stage.querySelector('#m2-reset-time').addEventListener('click', () => { daysBack = 30; renderSpatialView(stage); });

  stage.querySelector('#m2-attach-all').addEventListener('click', () => {
    const pick = files.slice(0, 6);
    pick.forEach((f) => attachToHost(f));
    showToast(`Attached ${pick.length} layer(s) to Raptor View`, 'success');
  });

  stage.querySelectorAll('[data-m2-del]').forEach((b) => {
    b.addEventListener('click', async () => {
      const p = b.getAttribute('data-m2-del');
      const f = files.find((x) => x.path === p) || { path: p, sizeBytes: 0 };
      if (await showDeleteConfirmModal([f])) {
        await api.remove([p]);
        showToast(`Deleted '${p}'`, 'success');
        renderSpatialView(stage);
      }
    });
  });

  // Single-BBox draw interaction over the live Raptor map
  const canvas = stage.querySelector('#m2-canvas');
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

    // Draw saved single BBox (or default SoCal highlight when bbox is active)
    if (store.state.bbox) {
      const x = rect.width * 0.22;
      const y = rect.height * 0.18;
      const w = rect.width * 0.34;
      const h = rect.height * 0.44;
      ctx.fillStyle = 'rgba(255, 242, 0, 0.22)';
      ctx.strokeStyle = '#fff200';
      ctx.lineWidth = 2.5;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
    }

    if (dragStart && dragCurr) {
      ctx.fillStyle = 'rgba(255, 242, 0, 0.25)';
      ctx.strokeStyle = '#fff200';
      ctx.lineWidth = 2.5;
      const rx = Math.min(dragStart.x, dragCurr.x);
      const ry = Math.min(dragStart.y, dragCurr.y);
      const rw = Math.abs(dragCurr.x - dragStart.x);
      const rh = Math.abs(dragCurr.y - dragStart.y);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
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
  window.addEventListener('mouseup', () => {
    if (!dragStart || !dragCurr) return;
    const dx = Math.abs(dragCurr.x - dragStart.x);
    const dy = Math.abs(dragCurr.y - dragStart.y);
    dragStart = null;
    dragCurr = null;
    if (dx > 16 && dy > 16) {
      // Map drawn box to Southern California / US East extent for real spatial query
      store.set({ bbox: [-122.4, 32.5, -115.1, 34.4] });
    } else {
      drawBbox();
    }
  }, { once: true });

  requestAnimationFrame(drawBbox);
}
