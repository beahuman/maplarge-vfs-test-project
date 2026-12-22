import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast, showPreviewModal } from '../modals.js';
import { renderTacticalView } from './tacticalView.js';

const messages = [
  {
    role: 'user',
    text: 'Stage the California wildfire layers and attach them to our active Raptor view.'
  }
];
let initialized = false;
let activeSubTab = 'cards'; // 'cards' | 'plan'
let confirmWrites = true;
let showBboxChip = true;

export async function renderUltraView(stage) {
  if (store.state.ultraSubMode === 'tactical') {
    await renderTacticalView(stage);
    return;
  }

  const s = store.state;
  const listing = await api.search('', s.q, s.ext);
  const files = listing.files || [];

  if (!initialized) {
    initialized = true;
    const defaultPlan = await api.plan('attach ca_wildfire_risk_2026_q4 and fire_perimeter_v4', '', []);
    messages.push({
      role: 'agent',
      text: 'Staged 2 primary California wildfire layers and cross-referenced GeoParquet bounds for Raptor.',
      model: 'Cloudflare Workers AI ready',
      matched: files.filter((f) => f.path.includes('california-insurance')).slice(0, 4),
      plan: defaultPlan,
      done: false
    });
  }

  stage.innerHTML = `
    <div class="m4-chat-modal">
      <div class="m4-head">
        <strong class="mono" style="display:flex;align-items:center;gap:0.5rem;color:#fff200;font-size:0.75rem;white-space:nowrap;flex-shrink:0;">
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
              <button class="hds-tag hds-tag-yellow" id="m4-dismiss-bbox" type="button" style="cursor:pointer;">
                × Raptor BBox: CA / Norfolk
              </button>
            ` : ''}
            <span class="hds-tag hds-tag-yellow">× ${s.attachedLayers.length} files attached</span>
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
    const attachCount = m.plan?.operations?.filter((o) => o.selected !== false).length || m.matched?.length || 2;
    return `
      <div class="m4-msg-agent" style="background:#181a1b;border:1px solid #4f5152;border-radius:0.5rem;padding:0.625rem 0.75rem;display:flex;flex-direction:column;gap:0.5rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
          <span class="mono" style="font-size:0.7188rem;font-weight:700;color:#fff200;">MAPPY · ${m.matched?.length || 2} MATCHED LAYERS + STAGING PLAN</span>
          ${m.model ? `<span class="hds-tag hds-tag-blue">${m.model}</span>` : ''}
        </div>
        <div style="font-size:0.75rem;color:#b8bec2;">${m.text}</div>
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

  const send = async () => {
    const inp = stage.querySelector('#m4-input');
    const prompt = inp.value.trim();
    if (!prompt) return;
    messages.push({ role: 'user', text: prompt });
    inp.value = '';
    try {
      const res = await api.chat(prompt, s.host, s.path, s.selected);
      messages.push({
        role: 'agent',
        text: res.reply,
        model: res.model,
        matched: files.filter((f) => prompt.toLowerCase().split(/\s+/).some((w) => w.length > 2 && f.path.toLowerCase().includes(w))).slice(0, 4),
        plan: res.plan,
        done: false
      });
    } catch (err) {
      messages.push({ role: 'agent', text: `Error: ${err.message}` });
    }
    renderUltraView(stage);
  };

  stage.querySelector('#m4-send').addEventListener('click', send);
  stage.querySelector('#m4-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  stage.querySelector('#m4-tab-cards').addEventListener('click', () => { activeSubTab = 'cards'; renderUltraView(stage); });
  stage.querySelector('#m4-tab-plan').addEventListener('click', () => { activeSubTab = 'plan'; renderUltraView(stage); });
  stage.querySelector('#m4-tab-orbit').addEventListener('click', () => store.set({ ultraSubMode: 'tactical' }));
  stage.querySelector('#m4-dismiss-bbox')?.addEventListener('click', () => { showBboxChip = false; renderUltraView(stage); });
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
