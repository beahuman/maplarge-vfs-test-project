import { api } from '../api.js';
import { store } from '../state.js';
import { attachToHost } from '../host.js';
import { showToast, showPromptModal, showDeleteConfirmModal } from '../modals.js';

export async function renderTacticalView(stage) {
  const s = store.state;
  const listing = await api.search('', '', '');
  const files = listing.files || [];
  const focusFile = files.find((f) => f.path.includes('california') || f.path.includes('norfolk')) || files[0];

  stage.innerHTML = `
    <div class="tactical-field">
      <div class="tactical-banner">
        <strong style="color:#fff200;letter-spacing:0.06em;">CONCEPT ULTRA B · TACTICAL INTENT FIELD (POST-FOLDER / POST-TABLE / POST-CHAT)</strong>
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="mono" style="color:#86efac;">?intent=${encodeURIComponent(s.intent)} · ${files.length} files</span>
          <button class="hds-btn hds-btn-outline hds-btn-sm" id="tac-back-chat" type="button">Back to Mappy Chat</button>
        </div>
      </div>

      <!-- Concentric Tactical Horizon Rings -->
      <div class="tactical-ring" style="width:240px;height:240px;"></div>
      <div class="tactical-ring" style="width:440px;height:440px;"></div>
      <div class="tactical-ring" style="width:660px;height:660px;"></div>

      <!-- Left: Lineage X-Ray Lens -->
      <aside class="tactical-lens-left">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#7dc8ec;margin-bottom:6px;">LINEAGE X-RAY LENS</div>
        <p style="margin:0 0 8px;font-size:11.5px;color:#b8bec2;">Exposes live DataStream edges &amp; byte rollups for active intent:</p>
        <div class="mono" style="font-size:11px;color:#f5fcff;line-height:1.6;">
          parcel_loss_scores_915k.csv →<br/>
          ca_wildfire_risk_2026_q4.parquet →<br/>
          fire_perimeter_v4.geojson
        </div>
      </aside>

      <!-- Center: Editable Mission Intent Core -->
      <div class="tactical-core">
        <div style="font-size:9.5px;font-weight:700;letter-spacing:0.08em;color:#fff200;margin-bottom:2px;">MISSION INTENT CORE (EDIT &amp; PRESS ENTER)</div>
        <input class="tactical-core-input" id="tac-intent-input" value="${s.intent.replace(/"/g, '&quot;')}" aria-label="Mission Intent Core" />
      </div>

      <!-- Right: Radial Action Lens -->
      <aside class="tactical-lens-right">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#fff200;margin-bottom:6px;">RADIAL ACTION LENS</div>
        <p style="margin:0 0 10px;font-size:11.5px;color:#b8bec2;">Zero-chrome 1-gesture ops on <span class="mono">${focusFile?.name || 'dataset'}</span>:</p>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${focusFile ? `<a class="hds-btn hds-btn-outline hds-btn-sm" href="${api.downloadUrl(focusFile.path)}" download>[Download]</a>` : ''}
          <button class="hds-btn hds-btn-outline hds-btn-sm" id="tac-mkdir" type="button">[New Folder]</button>
          <button class="hds-btn hds-btn-primary hds-btn-sm" id="tac-mount" type="button">[Mount to Raptor]</button>
          <button class="hds-btn hds-btn-danger hds-btn-sm" id="tac-del" type="button">[Delete]</button>
        </div>
      </aside>

      <!-- Bottom: Swarm Curators Approval Bar -->
      <div class="tactical-swarm-bar">
        <span style="color:#b8bec2;">SWARM CURATORS: <strong style="color:#f5fcff;">@Ingest-Curator</strong> · <strong style="color:#f5fcff;">@Geo-Indexer</strong> · <strong style="color:#fff200;">@Dedupe-Agent</strong> proposes staging 2 active layers</span>
        <button class="hds-btn hds-btn-primary hds-btn-sm" id="tac-approve" type="button">Approve</button>
      </div>
    </div>
  `;

  stage.querySelector('#tac-back-chat').addEventListener('click', () => store.set({ ultraSubMode: 'chat' }));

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

  stage.querySelector('#tac-mount').addEventListener('click', () => {
    if (focusFile) { attachToHost(focusFile); showToast(`Mounted '${focusFile.name}' to Raptor`, 'success'); }
  });
  stage.querySelector('#tac-mkdir').addEventListener('click', async () => {
    const name = await showPromptModal({ title: 'Create Folder', label: 'Folder name', placeholder: 'e.g. tactical-ops', confirmText: 'Create' });
    if (name) { await api.createFolder('', name); showToast(`Created '${name}'`, 'success'); }
  });
  stage.querySelector('#tac-del').addEventListener('click', async () => {
    if (focusFile && await showDeleteConfirmModal([focusFile])) {
      await api.remove([focusFile.path]);
      showToast(`Deleted '${focusFile.name}'`, 'success');
      renderTacticalView(stage);
    }
  });
  stage.querySelector('#tac-approve').addEventListener('click', () => {
    if (focusFile) attachToHost(focusFile);
    showToast('Swarm Curator proposal approved & synced to Host', 'success');
  });
}
