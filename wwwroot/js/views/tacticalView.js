import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { makeDraggable } from '../drag.js';
import { showToast, showMoveCopyModal, showDeleteConfirmModal, showPreviewModal } from '../modals.js';

let activeFocusPath = null;
let frozen = false;

export async function renderTacticalView(stage) {
  const s = store.state;
  const listing = await api.search('', '', '');
  const files = listing.files || [];

  const qTerms = s.intent.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const scored = files.map((f, idx) => {
    const hits = qTerms.filter((w) => f.path.toLowerCase().includes(w)).length;
    const base = f.path.includes('california') || f.path.includes('norfolk') || f.path.includes('maritime') ? 82 : 64;
    const score = Math.min(98, base + hits * 12 - (idx % 5) * 3);
    return { file: f, score };
  }).sort((a, b) => b.score - a.score);

  const orbitItems = scored.slice(0, 6);
  const focusItem = orbitItems.find((x) => x.file.path === activeFocusPath) || orbitItems[0];
  const focusFile = focusItem?.file || files[0];
  if (focusFile) activeFocusPath = focusFile.path;

  const orbitCoords = [
    { left: 43, top: 31, ring: 'Inner Ring · High Relevance' },
    { left: 58, top: 32, ring: 'Inner Ring · High Relevance' },
    { left: 37, top: 56, ring: 'Middle Ring · Supporting Context' },
    { left: 63, top: 57, ring: 'Middle Ring · Supporting Context' },
    { left: 49, top: 20, ring: 'Outer Ring · Archive Horizon' },
    { left: 50, top: 69, ring: 'Outer Ring · Archive Horizon' }
  ];
  const focusIdx = Math.max(0, orbitItems.findIndex((x) => x.file.path === focusFile?.path));
  const focusCoord = orbitCoords[focusIdx] || orbitCoords[0];

  const upstreamFile = files.find((f) => f.extension === 'csv' && f.path !== focusFile?.path) || files[1];
  const downstreamFile = files.find((f) => (f.extension === 'geojson' || f.extension === 'ipynb') && f.path !== focusFile?.path) || files[2];

  stage.innerHTML = `
    <div class="tactical-field">
      <div class="tactical-banner">
        <strong class="mono" style="color:#fff200;">CONCEPT ULTRA B · TACTICAL INTENT FIELD (POST-FOLDER / POST-TABLE / POST-CHAT)</strong>
        <span class="mono" style="color:#22c55e;">?intent=${encodeURIComponent(s.intent)} · ${files.length} files</span>
      </div>

      <!-- Radial Connector SVG from Mission Intent Core (50%, 47%) to focused node -->
      <svg style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;" viewBox="0 0 100 100" preserveAspectRatio="none">
        <line x1="50" y1="47" x2="${focusCoord.left}" y2="${focusCoord.top}" stroke="#fff200" stroke-width="0.28" stroke-dasharray="1.2 0.8" />
        <circle cx="${focusCoord.left}" cy="${focusCoord.top}" r="0.8" fill="#fff200" />
      </svg>

      <!-- 3 Concentric Tactical Orbit Rings -->
      <div class="tactical-ring" style="width:43.75rem;height:43.75rem;border:1.5px dashed #4f5152;">
        <span class="tactical-ring-lbl" style="color:#696c6e;">ARCHIVE HORIZON</span>
      </div>
      <div class="tactical-ring" style="width:29.375rem;height:29.375rem;border:1.5px dashed #939698;">
        <span class="tactical-ring-lbl" style="color:#696c6e;">SUPPORTING CONTEXT</span>
      </div>
      <div class="tactical-ring" style="width:15rem;height:15rem;border:1.5px dashed #7dc8ec;">
        <span class="tactical-ring-lbl" style="color:#7dc8ec;">HIGH MISSION RELEVANCE</span>
      </div>

      <!-- Orbiting Relevance Nodes -->
      ${orbitItems.map((item, i) => `
        <button class="tactical-orbit-node ${item.file.path === focusFile?.path ? 'active' : ''}"
                style="left:${orbitCoords[i].left}%;top:${orbitCoords[i].top}%;z-index:4;"
                data-tac-node="${item.file.path}" type="button">
          ${item.file.name} <span style="color:#7dc8ec;">· ${item.score}%</span>
        </button>
      `).join('')}

      <!-- Left: Stationary 338px Draggable Lineage X-Ray Lens -->
      <aside class="tactical-lens-left" id="tac-left-panel">
        <div id="tac-left-drag" style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">
          <span style="display:flex;align-items:center;gap:0.375rem;">
            <span style="color:#b8bec2;display:inline-flex;">${iconSvg('dotsVertical', 16)}</span>
            <strong class="mono" style="font-size:0.75rem;color:#7dc8ec;">LINEAGE X-RAY LENS</strong>
          </span>
          <span class="hds-tag hds-tag-yellow mono" style="font-size:0.625rem;">${focusItem?.score || 94}% MATCH</span>
        </div>
        <div style="font-size:0.75rem;color:#b8bec2;">
          ${focusCoord.ring} · ${formatBytes(focusFile?.sizeBytes || 0)} · EPSG:4326
        </div>
        <div style="display:flex;flex-direction:column;gap:0.375rem;">
          ${upstreamFile ? `
            <button class="tactical-lineage-step" data-tac-node="${upstreamFile.path}" type="button">
              <span>↑ Upstream: ${upstreamFile.name}</span>
              <span style="color:#b8bec2;">${formatBytes(upstreamFile.sizeBytes)}</span>
            </button>
          ` : ''}
          ${focusFile ? `
            <button class="tactical-lineage-step active" data-tac-preview="${focusFile.path}" type="button">
              <span>● Focus: ${focusFile.name}</span>
              <span>Preview</span>
            </button>
          ` : ''}
          ${downstreamFile ? `
            <button class="tactical-lineage-step" data-tac-node="${downstreamFile.path}" type="button">
              <span>↓ Downstream: ${downstreamFile.name}</span>
              <span style="color:#b8bec2;">${formatBytes(downstreamFile.sizeBytes)}</span>
            </button>
          ` : ''}
        </div>
      </aside>

      <!-- Center: Interactive Mission Intent Core Input -->
      <div class="tactical-core" id="tac-core">
        <div id="tac-core-drag" style="display:flex;align-items:center;gap:0.375rem;">
          <span style="color:#b8bec2;display:inline-flex;">${iconSvg('dotsVertical', 16)}</span>
          <span class="mono" style="font-size:0.6875rem;font-weight:700;color:#fff200;">MISSION INTENT CORE</span>
        </div>
        <div class="tactical-core-well">
          <span style="color:#fff200;display:inline-flex;flex-shrink:0;">${iconSvg('edit', 15)}</span>
          <input class="tactical-core-input" id="tac-intent-input" value="${s.intent.replace(/"/g, '&quot;')}" placeholder="${s.intent.replace(/"/g, '&quot;')}" aria-label="Mission Intent Core" />
          <button class="hds-btn hds-btn-primary hds-btn-icon-sm" id="tac-intent-submit" type="button" title="Re-orbit datasets">${iconSvg('send', 13)}</button>
        </div>
        <div style="font-size:0.625rem;color:#b8bec2;text-align:left;">Edit mission intent &amp; press Enter to re-orbit datasets</div>
      </div>

      <!-- Right: Stationary 338px Draggable Radial Action Lens with HDS Buttons -->
      <aside class="tactical-lens-right" id="tac-right-panel">
        <div id="tac-right-drag" style="display:flex;align-items:center;gap:0.375rem;">
          <span style="color:#b8bec2;display:inline-flex;">${iconSvg('dotsVertical', 16)}</span>
          <strong class="mono" style="font-size:0.75rem;color:#fff200;">RADIAL ACTION LENS</strong>
        </div>
        <strong class="mono" id="tac-focus-filename" style="font-size:0.8125rem;color:#f5fcff;word-break:break-all;">
          ${focusFile?.name || 'dataset'}
        </strong>
        <div style="display:flex;flex-direction:column;gap:0.5rem;">
          ${focusFile ? `<a class="hds-btn hds-btn-primary" href="${api.downloadUrl(focusFile.path)}" download>${iconSvg('download', 15)} Download File</a>` : ''}
          <button class="hds-btn hds-btn-outline" id="tac-mount" type="button">${iconSvg('terminal', 15)} Mount in GPU Notebook</button>
          <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:0.5rem;">
            <label class="hds-btn hds-btn-outline" style="cursor:pointer;">
              ${iconSvg('upload', 14)} Upload
              <input type="file" id="tac-upload" multiple hidden />
            </label>
            <button class="hds-btn hds-btn-outline" id="tac-move" type="button">${iconSvg('move', 14)} Move</button>
            <button class="hds-btn hds-btn-outline" id="tac-copy" type="button">${iconSvg('copy', 14)} Copy</button>
            <button class="hds-btn hds-btn-danger" id="tac-del" type="button">${iconSvg('trash', 14)} Delete</button>
          </div>
        </div>
      </aside>

      <!-- Bottom: Swarm Curators Bar -->
      <div class="tactical-swarm-bar">
        <span style="color:#b8bec2;">
          <strong class="mono" style="color:#7dc8ec;">SWARM CURATORS:</strong>
          <strong style="color:#f5fcff;">@Ingest-Curator</strong> · <strong style="color:#f5fcff;">@Geo-Indexer</strong> · <strong style="color:#fff200;">@Dedupe-Agent</strong>
          ${frozen ? '· Field frozen for snapshot inspection' : 'proposes staging 2 active layers'}
        </span>
        <div style="display:flex;gap:0.5rem;flex-shrink:0;">
          <button class="hds-btn hds-btn-outline hds-btn-sm" id="tac-back-chat" type="button">Back to Mappy</button>
          <button class="hds-btn hds-btn-cyan-outline hds-btn-sm" id="tac-freeze" type="button">${frozen ? 'Unfreeze' : 'Freeze'}</button>
          <button class="hds-btn hds-btn-primary hds-btn-sm" id="tac-approve" type="button">Approve</button>
        </div>
      </div>
    </div>
  `;

  makeDraggable(stage.querySelector('#tac-left-panel'), stage.querySelector('#tac-left-drag'));
  makeDraggable(stage.querySelector('#tac-right-panel'), stage.querySelector('#tac-right-drag'));
  makeDraggable(stage.querySelector('#tac-core'), stage.querySelector('#tac-core-drag'));

  const intentInp = stage.querySelector('#tac-intent-input');
  intentInp.addEventListener('focus', () => {
    if (intentInp.value) {
      intentInp.placeholder = intentInp.value;
      intentInp.value = '';
    }
  });

  stage.querySelector('#tac-back-chat').addEventListener('click', () => store.set({ ultraSubMode: 'chat' }));

  stage.querySelectorAll('[data-tac-node]').forEach((b) => {
    b.addEventListener('click', () => {
      activeFocusPath = b.getAttribute('data-tac-node');
      renderTacticalView(stage);
    });
  });

  stage.querySelectorAll('[data-tac-preview]').forEach((b) => {
    b.addEventListener('click', () => showPreviewModal(b.getAttribute('data-tac-preview')));
  });

  const submitIntent = async () => {
    const intent = stage.querySelector('#tac-intent-input').value.trim();
    if (!intent) return;
    store.set({ intent });
    try {
      const res = await api.chat(intent, s.host, '', []);
      showToast(`${res.model}: ${res.reply}`, 'info');
    } catch (err) { showToast(err.message, 'error'); }
  };

  stage.querySelector('#tac-intent-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitIntent();
  });
  stage.querySelector('#tac-intent-submit').addEventListener('click', submitIntent);

  stage.querySelector('#tac-upload').addEventListener('change', async (e) => {
    if (!e.target.files?.length) return;
    const res = await api.upload('uploads', e.target.files);
    showToast(`Uploaded ${res.uploaded.length} file(s) to /uploads`, 'success');
    renderTacticalView(stage);
  });

  stage.querySelector('#tac-move').addEventListener('click', async () => {
    if (!focusFile) return;
    const pick = await showMoveCopyModal('Move', 1);
    if (pick) { await api.move([focusFile.path], pick.destinationFolder, pick.overwrite); showToast(`Moved to /${pick.destinationFolder || 'home'}`, 'success'); renderTacticalView(stage); }
  });

  stage.querySelector('#tac-copy').addEventListener('click', async () => {
    if (!focusFile) return;
    const pick = await showMoveCopyModal('Copy', 1);
    if (pick) { await api.copy([focusFile.path], pick.destinationFolder, pick.overwrite); showToast(`Copied to /${pick.destinationFolder || 'home'}`, 'success'); renderTacticalView(stage); }
  });

  stage.querySelector('#tac-mount').addEventListener('click', () => {
    if (focusFile) { attachToHost(focusFile); showToast(`Mounted '${focusFile.name}' in Notebook & Raptor`, 'success'); }
  });

  stage.querySelector('#tac-del').addEventListener('click', async () => {
    if (focusFile && await showDeleteConfirmModal([focusFile])) {
      await api.remove([focusFile.path]);
      activeFocusPath = null;
      showToast(`Deleted '${focusFile.name}'`, 'success');
      renderTacticalView(stage);
    }
  });

  stage.querySelector('#tac-approve').addEventListener('click', () => {
    if (focusFile) attachToHost(focusFile);
    showToast('Swarm Curator proposal approved & synced to Host', 'success');
  });

  stage.querySelector('#tac-freeze').addEventListener('click', () => {
    frozen = !frozen;
    showToast(frozen ? 'Intent orbit frozen' : 'Intent orbit resumed', 'info');
    renderTacticalView(stage);
  });
}
