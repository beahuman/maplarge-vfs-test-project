import { api } from '../api.js';
import { store } from '../state.js';
import { attachToHost } from '../host.js';
import { showToast, showPromptModal, showMoveCopyModal, showDeleteConfirmModal } from '../modals.js';

let activeFocusPath = null;
let frozen = false;

export async function renderTacticalView(stage) {
  const s = store.state;
  const listing = await api.search('', '', '');
  const files = listing.files || [];

  const orbitCandidates = files.filter((f) =>
    f.path.includes('california') || f.path.includes('norfolk') || f.path.includes('hormuz') || f.path.includes('radar')
  ).slice(0, 6);

  const focusFile = files.find((f) => f.path === activeFocusPath) || orbitCandidates[0] || files[0];
  if (focusFile) activeFocusPath = focusFile.path;

  const orbitCoords = [
    { left: '43%', top: '34%' },
    { left: '58%', top: '35%' },
    { left: '36%', top: '57%' },
    { left: '63%', top: '58%' },
    { left: '48%', top: '24%' },
    { left: '51%', top: '69%' }
  ];

  stage.innerHTML = `
    <div class="tactical-field">
      <div class="tactical-banner">
        <strong class="mono" style="color:#fff200;">CONCEPT ULTRA B · TACTICAL INTENT FIELD (POST-FOLDER / POST-TABLE / POST-CHAT)</strong>
        <div style="display:flex;align-items:center;gap:0.75rem;">
          <span class="mono" style="color:#22c55e;">?intent=${encodeURIComponent(s.intent)} · ${files.length} files</span>
          <button class="hds-btn hds-btn-cyan-outline hds-btn-sm" id="tac-back-chat" type="button">Back to Mappy Chat</button>
        </div>
      </div>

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
      ${orbitCandidates.map((f, i) => `
        <button class="tactical-orbit-node ${f.path === focusFile?.path ? 'active' : ''}"
                style="left:${orbitCoords[i].left};top:${orbitCoords[i].top};"
                data-tac-node="${f.path}" type="button">
          ${f.name}
        </button>
      `).join('')}

      <!-- Left: Lineage X-Ray Lens -->
      <aside class="tactical-lens-left">
        <div class="mono" style="font-size:0.75rem;font-weight:700;color:#7dc8ec;margin-bottom:0.5rem;">LINEAGE X-RAY LENS</div>
        <p style="margin:0 0 0.625rem;font-size:0.7188rem;color:#b8bec2;">Exposes live DataStream edges &amp; provenance for active mission focus:</p>
        <div class="mono" style="font-size:0.6875rem;color:#f5fcff;line-height:1.65;">
          parcel_loss_scores_915k.csv →<br/>
          ${focusFile?.name || 'ca_wildfire_risk_2026_q4.parquet'} →<br/>
          fire_perimeter_v4.geojson
        </div>
      </aside>

      <!-- Center: Editable Mission Intent Core -->
      <div class="tactical-core">
        <div class="mono" style="font-size:0.6563rem;font-weight:700;color:#fff200;margin-bottom:0.125rem;">MISSION INTENT CORE</div>
        <input class="tactical-core-input" id="tac-intent-input" value="${s.intent.replace(/"/g, '&quot;')}" aria-label="Mission Intent Core" />
      </div>

      <!-- Right: Radial Action Lens (All 6 Actions from 30:319) -->
      <aside class="tactical-lens-right">
        <div class="mono" style="font-size:0.75rem;font-weight:700;color:#fff200;margin-bottom:0.5rem;">RADIAL ACTION LENS</div>
        <p style="margin:0 0 0.625rem;font-size:0.7188rem;color:#b8bec2;">Zero-chrome 1-gesture ops on <span class="mono" style="color:#f5fcff;">${focusFile?.name || 'dataset'}</span>:</p>
        <div style="display:flex;flex-wrap:wrap;gap:0.375rem;">
          ${focusFile ? `<a class="hds-btn hds-btn-outline hds-btn-sm" href="${api.downloadUrl(focusFile.path)}" download>[Download]</a>` : ''}
          <label class="hds-btn hds-btn-outline hds-btn-sm" style="cursor:pointer;">
            [Upload Here]
            <input type="file" id="tac-upload" multiple hidden />
          </label>
          <button class="hds-btn hds-btn-outline hds-btn-sm" id="tac-move" type="button">[Move]</button>
          <button class="hds-btn hds-btn-outline hds-btn-sm" id="tac-copy" type="button">[Copy]</button>
          <button class="hds-btn hds-btn-danger-outline hds-btn-sm" id="tac-del" type="button">[Delete]</button>
          <button class="hds-btn hds-btn-primary hds-btn-sm" id="tac-mount" type="button">[Mount Notebook]</button>
        </div>
      </aside>

      <!-- Bottom: Swarm Curators Bar (1080x58) -->
      <div class="tactical-swarm-bar">
        <span style="color:#b8bec2;">
          <strong class="mono" style="color:#7dc8ec;">SWARM CURATORS:</strong>
          <strong style="color:#f5fcff;">@Ingest-Curator</strong> · <strong style="color:#f5fcff;">@Geo-Indexer</strong> · <strong style="color:#fff200;">@Dedupe-Agent</strong>
          ${frozen ? '· Field frozen for snapshot inspection' : 'proposes staging 2 active layers'}
        </span>
        <div style="display:flex;gap:0.5rem;flex-shrink:0;">
          <button class="hds-btn hds-btn-primary hds-btn-sm" id="tac-approve" type="button">Approve</button>
          <button class="hds-btn hds-btn-cyan-outline hds-btn-sm" id="tac-freeze" type="button">${frozen ? 'Unfreeze' : 'Freeze'}</button>
        </div>
      </div>
    </div>
  `;

  stage.querySelector('#tac-back-chat').addEventListener('click', () => store.set({ ultraSubMode: 'chat' }));

  stage.querySelectorAll('[data-tac-node]').forEach((b) => {
    b.addEventListener('click', () => {
      activeFocusPath = b.getAttribute('data-tac-node');
      renderTacticalView(stage);
    });
  });

  const inp = stage.querySelector('#tac-intent-input');
  inp.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    const intent = inp.value.trim();
    if (!intent) return;
    store.set({ intent });
    try {
      const res = await api.chat(intent, s.host, '', []);
      showToast(`${res.model}: ${res.reply}`, 'info');
    } catch (err) { showToast(err.message, 'error'); }
  });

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
