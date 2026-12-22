import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost, applyHostTransform, attachMapPanZoom } from '../host.js';
import { makeDraggable } from '../drag.js';
import { showToast, showPreviewModal } from '../modals.js';
import { renderTacticalView } from './tacticalView.js';

const messages = [
  {
    role: 'agent',
    text: 'Hello! I am Mappy, your Host-Adaptive VFS assistant. Ask me to find, stage, organize, or explain datasets — or draw a bounding box on the Raptor map to query spatial layers directly.',
    starters: [
      'Stage California wildfire GeoParquets for Raptor',
      'Find Q4 maritime AIS tracks > 50 MB',
      'Audit duplicate CSVs in /datasets/california-insurance/'
    ]
  }
];
let activeSubTab = 'cards'; // 'cards' | 'plan'
let confirmWrites = true;
let showBboxChip = true;
let showAttachedChip = true;
let drawMode = false;
let bboxRectRatio = null;

export async function renderUltraView(stage) {
  if (store.state.ultraSubMode === 'tactical') {
    await renderTacticalView(stage);
    return;
  }

  const s = store.state;
  const listing = await api.search('', s.q, s.ext);
  const files = listing.files || [];

  stage.innerHTML = `
    <div class="m2-overlay" id="m4-map-overlay">
      <canvas class="m2-draw-canvas ${drawMode ? '' : 'pan-only'}" id="m4-map-canvas"></canvas>

      <div style="position:absolute;top:0;left:0;display:flex;align-items:center;gap:0.5rem;pointer-events:auto;">
        <div class="m2-seg-row" style="width:auto;" role="toolbar" aria-label="Map Interaction Mode">
          <button class="m2-mode-btn ${!drawMode ? 'active' : ''}" id="m4-pan-btn" type="button">Pan / Inspect</button>
          <button class="m2-mode-btn ${drawMode ? 'active' : ''}" id="m4-draw-btn" type="button">${iconSvg('crosshair', 15)} Draw BBox</button>
          <button class="m2-clear-btn" id="m4-clear-bbox" ${bboxRectRatio ? '' : 'disabled'} type="button">${iconSvg('x', 14)} Clear</button>
        </div>
      </div>

      <div class="map-zoom-controls" aria-label="Map Zoom Controls">
        <button class="hds-btn hds-btn-ghost hds-btn-icon-sm" id="m4-zoom-in" type="button" title="Zoom In">+</button>
        <button class="hds-btn hds-btn-ghost hds-btn-icon-sm" id="m4-zoom-out" type="button" title="Zoom Out">-</button>
        <button class="hds-btn hds-btn-ghost hds-btn-sm" id="m4-zoom-reset" type="button" title="Reset Map View" style="height:1.5rem;padding:0 0.375rem;">Reset</button>
      </div>

      <div class="m4-chat-modal" id="m4-chat-modal">
        <div class="m4-head" id="m4-drag-handle">
          <strong class="mono" style="display:flex;align-items:center;gap:0.5rem;color:#fff200;font-size:0.75rem;white-space:nowrap;flex-shrink:0;">
            <span style="color:#b8bec2;display:inline-flex;">${iconSvg('dotsVertical', 16)}</span>
            ${iconSvg('sparkle', 15)} MAPPY · HOST CONTEXT SYNCED
          </strong>
          <span class="hds-tag" style="min-width:0;overflow:hidden;text-overflow:ellipsis;">${s.host === 'raptor' ? 'California Insurance' : 'Data Studio'} (/${s.path || 'home'}/ · ${files.length} files)</span>
        </div>

        <div class="m4-body" id="m4-body">
          ${messages.map((m, idx) => renderMessage(m, idx)).join('')}
        </div>

        <div class="m4-foot">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;">
            <div style="display:flex;gap:0.375rem;flex-wrap:wrap;">
              ${showBboxChip ? `
                <button class="hds-tag hds-tag-yellow" id="m4-dismiss-bbox" type="button" style="cursor:pointer;" title="Dismiss host context chip">
                  × Raptor BBox: CA / Norfolk
                </button>
              ` : ''}
              ${showAttachedChip ? `
                <button class="hds-tag hds-tag-yellow" id="m4-dismiss-attached" type="button" style="cursor:pointer;" title="Dismiss attached files chip">
                  × ${s.attachedLayers.length} files attached
                </button>
              ` : ''}
            </div>
            <div class="m4-subtabs" role="tablist">
              <button class="m4-subtab ${activeSubTab === 'cards' ? 'active' : ''}" id="m4-tab-cards" type="button">Cards</button>
              <button class="m4-subtab ${activeSubTab === 'plan' ? 'active' : ''}" id="m4-tab-plan" type="button">Diff Plan</button>
              <button class="m4-subtab" id="m4-tab-orbit" type="button">Intent Orbit</button>
            </div>
          </div>

          <div class="m4-input-box">
            <input class="m4-input-field" id="m4-input" placeholder="Ask Mappy to stage, filter, move, or attach layers to Raptor..." />
            <button class="hds-btn hds-btn-primary hds-btn-icon" id="m4-send" type="button" aria-label="Send">${iconSvg('send', 14)}</button>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
            <div style="display:flex;align-items:center;gap:0.5rem;">
              <label class="hds-btn hds-btn-cyan-outline" style="width:1.75rem;height:1.75rem;padding:0;cursor:pointer;" title="Upload files to VFS">
                ${iconSvg('plus', 14)}
                <input type="file" id="m4-upload" multiple hidden />
              </label>
              <button class="hds-btn hds-btn-cyan-outline hds-btn-sm" id="m4-mode-toggle" type="button">
                Mode: ${confirmWrites ? 'Confirm Writes' : 'Read-Only'}
              </button>
            </div>
            <span class="mono" style="font-size:0.7188rem;color:#fff200;">${files.length} files · ${formatBytes(listing.totalSizeBytes)}</span>
          </div>
        </div>
      </div>
    </div>
  `;

  function renderMessage(m, idx) {
    if (m.role === 'user') {
      return `
        <div class="m4-msg-user" style="background:#181a1b;border:1px solid #0094d9;border-radius:0.5rem;padding:0.5rem 0.75rem;">
          <div class="mono" style="font-size:0.6875rem;font-weight:700;color:#0094d9;margin-bottom:0.25rem;">OPERATOR</div>
          <div style="font-size:0.75rem;color:#f5fcff;">${m.text}</div>
        </div>
      `;
    }
    const attachCount = m.plan?.operations?.filter((o) => o.selected !== false).length || m.matched?.length || 0;
    return `
      <div class="m4-msg-agent" style="background:#181a1b;border:1px solid #4f5152;border-radius:0.5rem;padding:0.625rem 0.75rem;display:flex;flex-direction:column;gap:0.5rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
          <span class="mono" style="font-size:0.7188rem;font-weight:700;color:#fff200;">${m.matched ? `MAPPY · ${m.matched.length} MATCHED LAYERS` : 'MAPPY · READY'}</span>
          ${m.model ? `<span class="hds-tag hds-tag-blue">${m.model}</span>` : ''}
        </div>
        <div style="font-size:0.75rem;color:#b8bec2;">${m.text}</div>
        ${m.starters?.length ? `
          <div style="display:flex;flex-direction:column;gap:0.375rem;">
            ${m.starters.map((st) => `
              <button class="hds-btn hds-btn-outline hds-btn-sm" data-m4-starter="${st.replace(/"/g, '&quot;')}" style="justify-content:flex-start;height:auto;padding:0.375rem 0.625rem;white-space:normal;text-align:left;" type="button">
                ${iconSvg('sparkle', 13)} ${st}
              </button>
            `).join('')}
          </div>
        ` : ''}
        ${m.matched?.length && activeSubTab === 'cards' ? `
          <div class="m4-card-grid">
            ${m.matched.map((f) => `
              <div class="m4-file-card" data-m4-preview="${f.path}">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span class="hds-tag hds-tag-yellow mono">${(f.extension || 'file').toUpperCase()}</span>
                  <span class="mono" style="font-size:0.6563rem;color:#b8bec2;">${formatBytes(f.sizeBytes)}</span>
                </div>
                <strong class="mono" style="font-size:0.7188rem;color:#f5fcff;word-break:break-all;">${f.name}</strong>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${m.plan && activeSubTab === 'plan' ? `
          <div style="display:flex;flex-direction:column;gap:0.375rem;">
            ${m.plan.operations.map((o, oi) => `
              <label style="display:flex;align-items:center;gap:0.5rem;padding:0.375rem 0.5rem;background:#222629;border:1px solid #4f5152;border-radius:0.375rem;font-size:0.6875rem;">
                <input type="checkbox" data-m4-op="${idx}:${oi}" ${o.selected !== false ? 'checked' : ''} />
                <span class="mono" style="color:#f5fcff;">${o.action.toUpperCase()} ${o.sourcePath}</span>
              </label>
            `).join('')}
          </div>
        ` : ''}
        ${m.plan ? `
          <div style="background:#222629;border:1px solid #4f5152;border-radius:0.5rem;padding:0.5rem 0.625rem;display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
            <span class="mono" style="font-size:0.7188rem;color:#fff200;">POST /api/raptor/attach</span>
            <div style="display:flex;align-items:center;gap:0.375rem;">
              ${!m.done ? `<button class="hds-btn hds-btn-outline" data-m4-edit="${idx}" type="button">Edit</button>` : ''}
              ${!m.done ? `<button class="hds-btn hds-btn-primary" data-m4-exec="${idx}" type="button">Approve (${attachCount})</button>` : `<span class="hds-tag hds-tag-green">Attached</span>`}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  const sendPrompt = async (promptText) => {
    const prompt = (promptText || '').trim();
    if (!prompt) return;
    messages.push({ role: 'user', text: prompt });
    try {
      const res = await api.chat(prompt, s.host, s.path, s.selected);
      const matched = files.filter((f) =>
        prompt.toLowerCase().split(/\s+/).some((w) => w.length > 2 && f.path.toLowerCase().includes(w))
      ).slice(0, 4);
      messages.push({
        role: 'agent',
        text: res.reply,
        model: res.model,
        matched: matched.length ? matched : files.slice(0, 4),
        plan: res.plan,
        done: false
      });
    } catch (err) {
      messages.push({ role: 'agent', text: `Error: ${err.message}` });
    }
    renderUltraView(stage);
  };

  makeDraggable(stage.querySelector('#m4-chat-modal'), stage.querySelector('#m4-drag-handle'));
  attachMapPanZoom(stage.querySelector('#m4-map-overlay'), () => !drawMode);

  stage.querySelector('#m4-zoom-in')?.addEventListener('click', () => {
    store.state.mapCam.zoom = Math.min(3.0, store.state.mapCam.zoom * 1.18);
    applyHostTransform();
  });
  stage.querySelector('#m4-zoom-out')?.addEventListener('click', () => {
    const next = Math.max(1.0, store.state.mapCam.zoom * 0.85);
    store.state.mapCam = next <= 1.0 ? { x: 0, y: 0, zoom: 1.0 } : { ...store.state.mapCam, zoom: next };
    applyHostTransform();
  });
  stage.querySelector('#m4-zoom-reset')?.addEventListener('click', () => {
    store.state.mapCam = { x: 0, y: 0, zoom: 1 };
    applyHostTransform();
  });

  stage.querySelector('#m4-pan-btn').addEventListener('click', () => { drawMode = false; renderUltraView(stage); });
  stage.querySelector('#m4-draw-btn').addEventListener('click', () => { drawMode = true; renderUltraView(stage); });
  stage.querySelector('#m4-clear-bbox').addEventListener('click', () => { bboxRectRatio = null; renderUltraView(stage); });

  // Draw BBox on Raptor map -> automatically engages Mappy
  const m4Canvas = stage.querySelector('#m4-map-canvas');
  let dragStart = null;
  let dragCurr = null;
  const drawM4Box = () => {
    const rect = m4Canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    m4Canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    m4Canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = m4Canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const paint = (x, y, w, h) => {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 242, 0, 0.22)';
      ctx.strokeStyle = '#fff200';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    };
    if (dragStart && dragCurr) {
      paint(Math.min(dragStart.x, dragCurr.x), Math.min(dragStart.y, dragCurr.y), Math.abs(dragCurr.x - dragStart.x), Math.abs(dragCurr.y - dragStart.y));
    } else if (bboxRectRatio) {
      paint(rect.width * bboxRectRatio.x, rect.height * bboxRectRatio.y, rect.width * bboxRectRatio.w, rect.height * bboxRectRatio.h);
    }
  };
  m4Canvas.addEventListener('mousedown', (e) => {
    if (!drawMode) return;
    const rect = m4Canvas.getBoundingClientRect();
    dragStart = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    dragCurr = dragStart;
  });
  m4Canvas.addEventListener('mousemove', (e) => {
    if (!dragStart) return;
    const rect = m4Canvas.getBoundingClientRect();
    dragCurr = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    drawM4Box();
  });
  m4Canvas.addEventListener('mouseup', async () => {
    if (!dragStart || !dragCurr) return;
    const rect = m4Canvas.getBoundingClientRect();
    const dx = Math.abs(dragCurr.x - dragStart.x);
    const dy = Math.abs(dragCurr.y - dragStart.y);
    if (dx > 16 && dy > 16 && rect.width > 0 && rect.height > 0) {
      bboxRectRatio = {
        x: Math.min(dragStart.x, dragCurr.x) / rect.width,
        y: Math.min(dragStart.y, dragCurr.y) / rect.height,
        w: dx / rect.width,
        h: dy / rect.height
      };
      dragStart = null;
      dragCurr = null;
      const bbox = [-122.4, 32.5, -115.1, 34.4];
      store.state.bbox = bbox;
      const spatial = await api.spatial({ bbox });
      const spFiles = (spatial.files || []).slice(0, 4);
      const plan = await api.plan(`stage ${spFiles.map((f) => f.name).join(' ')}`, s.path, []);
      messages.push({ role: 'user', text: `Query & stage spatial layers inside BBox [${bbox.join(', ')}]` });
      messages.push({
        role: 'agent',
        text: `Detected ${spatial.files?.length || spFiles.length} datasets intersecting your drawn Raptor BBox. Ready to stage and attach.`,
        model: 'Host BBox Sync',
        matched: spFiles,
        plan,
        done: false
      });
      renderUltraView(stage);
    } else {
      dragStart = null;
      dragCurr = null;
      drawM4Box();
    }
  });
  requestAnimationFrame(drawM4Box);

  stage.querySelector('#m4-send').addEventListener('click', () => {
    const inp = stage.querySelector('#m4-input');
    const val = inp.value.trim();
    inp.value = '';
    sendPrompt(val);
  });
  stage.querySelector('#m4-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const val = e.target.value.trim();
      e.target.value = '';
      sendPrompt(val);
    }
  });
  stage.querySelectorAll('[data-m4-starter]').forEach((b) => {
    b.addEventListener('click', () => sendPrompt(b.getAttribute('data-m4-starter')));
  });
  stage.querySelector('#m4-tab-cards').addEventListener('click', () => { activeSubTab = 'cards'; renderUltraView(stage); });
  stage.querySelector('#m4-tab-plan').addEventListener('click', () => { activeSubTab = 'plan'; renderUltraView(stage); });
  stage.querySelector('#m4-tab-orbit').addEventListener('click', () => store.set({ ultraSubMode: 'tactical' }));
  stage.querySelector('#m4-dismiss-bbox')?.addEventListener('click', (e) => { showBboxChip = false; e.currentTarget.remove(); });
  stage.querySelector('#m4-dismiss-attached')?.addEventListener('click', (e) => { showAttachedChip = false; e.currentTarget.remove(); });
  stage.querySelector('#m4-mode-toggle').addEventListener('click', () => { confirmWrites = !confirmWrites; renderUltraView(stage); });
  stage.querySelector('#m4-upload').addEventListener('change', async (e) => {
    if (!e.target.files?.length) return;
    const res = await api.upload(s.path, e.target.files);
    showToast(`Uploaded ${res.uploaded.length} file(s)`, 'success');
    renderUltraView(stage);
  });

  stage.querySelectorAll('[data-m4-preview]').forEach((card) => {
    card.addEventListener('click', () => showPreviewModal(card.getAttribute('data-m4-preview')));
  });

  stage.querySelectorAll('[data-m4-op]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const [mi, oi] = cb.getAttribute('data-m4-op').split(':').map(Number);
      messages[mi].plan.operations[oi].selected = cb.checked;
    });
  });

  stage.querySelectorAll('[data-m4-edit]').forEach((b) => {
    b.addEventListener('click', () => { activeSubTab = 'plan'; renderUltraView(stage); });
  });

  stage.querySelectorAll('[data-m4-exec]').forEach((b) => {
    b.addEventListener('click', async () => {
      if (!confirmWrites) {
        showToast('Switch to Confirm Writes mode to execute mutations', 'warn');
        return;
      }
      const msg = messages[Number(b.getAttribute('data-m4-exec'))];
      const ops = msg.plan.operations.filter((o) => o.selected !== false);
      const res = await api.executePlan(ops);
      for (const op of ops.filter((o) => o.action === 'attach')) {
        const f = files.find((x) => x.path === op.sourcePath) || { name: op.sourcePath.split('/').pop(), path: op.sourcePath };
        attachToHost(f);
      }
      msg.done = true;
      showToast(`Mappy executed & attached ${res.executed} operation(s)`, 'success');
      renderUltraView(stage);
    });
  });

  const body = stage.querySelector('#m4-body');
  body.scrollTop = body.scrollHeight;
}
