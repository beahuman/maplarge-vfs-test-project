import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast } from '../modals.js';
import { renderTacticalView } from './tacticalView.js';

const messages = [
  {
    role: 'user',
    text: 'Stage the California wildfire layers and attach them to our active Raptor view.'
  }
];
let initialized = false;
let activeSubTab = 'cards'; // 'cards' | 'plan'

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
      text: 'MAPPY · 2 MATCHED LAYERS + STAGING PLAN',
      model: 'Cloudflare Workers AI ready',
      matched: files.filter((f) => f.path.includes('california-insurance')).slice(0, 4),
      plan: defaultPlan,
      done: false
    });
  }

  stage.innerHTML = `
    <div class="m4-chat-modal">
      <div class="m4-head">
        <strong style="display:flex;align-items:center;gap:6px;color:#fff200;font-size:12px;letter-spacing:0.04em;">
          ${iconSvg('sparkle', 15)} MAPPY · HOST CONTEXT SYNCED
        </strong>
        <span class="hds-tag">${s.host === 'raptor' ? 'California Insurance' : 'Data Studio'} · ${files.length} files</span>
      </div>

      <div class="m4-body" id="m4-body">
        ${messages.map((m, idx) => renderMessage(m, idx)).join('')}
      </div>

      <div class="m4-foot">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            <span class="hds-tag">Raptor BBox: CA / Norfolk</span>
            <span class="hds-tag hds-tag-yellow">${s.attachedLayers.length} files attached</span>
          </div>
          <div style="display:flex;gap:4px;">
            <button class="hds-btn hds-btn-sm ${activeSubTab === 'cards' ? 'hds-btn-primary' : 'hds-btn-outline'}" id="m4-tab-cards" type="button">Cards</button>
            <button class="hds-btn hds-btn-sm ${activeSubTab === 'plan' ? 'hds-btn-primary' : 'hds-btn-outline'}" id="m4-tab-plan" type="button">Diff Plan</button>
            <button class="hds-btn hds-btn-sm hds-btn-outline" id="m4-tab-orbit" type="button">Intent Orbit</button>
          </div>
        </div>

        <div style="display:flex;gap:4px;flex-wrap:wrap;">
          <button class="hds-btn hds-btn-ghost hds-btn-sm" data-m4-quick="Summarize CA wildfire files" type="button">Summarize CA wildfire</button>
          <button class="hds-btn hds-btn-ghost hds-btn-sm" data-m4-quick="Attach fire perimeter to Raptor" type="button">Attach fire perimeter</button>
          <button class="hds-btn hds-btn-ghost hds-btn-sm" data-m4-quick="Copy geojson to uploads" type="button">Copy geojson</button>
        </div>

        <div style="display:flex;gap:6px;">
          <input class="hds-input" id="m4-input" style="flex:1;" placeholder="Ask Mappy (Workers AI Llama-3.2-3B) or stage file ops…" />
          <button class="hds-btn hds-btn-primary hds-btn-icon" id="m4-send" type="button" aria-label="Send">${iconSvg('send', 14)}</button>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#939698;">
          <span class="hds-tag">Mode: Confirm Writes</span>
          <span class="mono">${files.length} files · ${formatBytes(listing.totalSizeBytes)}</span>
        </div>
      </div>
    </div>
  `;

  function renderMessage(m, idx) {
    if (m.role === 'user') {
      return `
        <div style="border:1px solid #0094d9;border-radius:8px;padding:10px 12px;background:rgba(0,148,217,0.08);">
          <div style="font-size:10px;font-weight:700;color:#7dc8ec;margin-bottom:4px;">OPERATOR</div>
          <div style="font-size:12.5px;">${m.text}</div>
        </div>
      `;
    }
    return `
      <div style="border:1px solid #4f5152;border-radius:8px;padding:10px 12px;background:#14181c;display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:10.5px;font-weight:700;color:#fff200;">${m.text}</span>
          ${m.model ? `<span class="hds-tag hds-tag-blue">${m.model}</span>` : ''}
        </div>
        ${m.matched?.length && activeSubTab === 'cards' ? `
          <div class="m4-card-grid">
            ${m.matched.map((f) => `
              <div class="m4-file-card">
                <div style="display:flex;justify-content:space-between;"><span class="hds-tag hds-tag-yellow">${(f.extension || 'file').toUpperCase()}</span><span class="mono" style="font-size:10.5px;">${formatBytes(f.sizeBytes)}</span></div>
                <strong style="font-size:11.5px;word-break:break-all;">${f.name}</strong>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${m.plan ? `
          <div style="border:1px solid #2a2e32;border-radius:6px;padding:8px;background:#0c0f12;display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span class="mono" style="font-size:11px;color:#b8bec2;">${m.plan.summary}</span>
            ${!m.done ? `<button class="hds-btn hds-btn-primary hds-btn-sm" data-m4-exec="${idx}" type="button">Approve &amp; Execute</button>` : `<span class="hds-tag hds-tag-blue">Executed</span>`}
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
  stage.querySelectorAll('[data-m4-quick]').forEach((b) => {
    b.addEventListener('click', () => {
      stage.querySelector('#m4-input').value = b.getAttribute('data-m4-quick');
      send();
    });
  });
  stage.querySelector('#m4-tab-cards').addEventListener('click', () => { activeSubTab = 'cards'; renderUltraView(stage); });
  stage.querySelector('#m4-tab-plan').addEventListener('click', () => { activeSubTab = 'plan'; renderUltraView(stage); });
  stage.querySelector('#m4-tab-orbit').addEventListener('click', () => store.set({ ultraSubMode: 'tactical' }));

  stage.querySelectorAll('[data-m4-exec]').forEach((b) => {
    b.addEventListener('click', async () => {
      const msg = messages[Number(b.getAttribute('data-m4-exec'))];
      const res = await api.executePlan(msg.plan.operations);
      for (const op of msg.plan.operations.filter((o) => o.action === 'attach')) {
        const f = files.find((x) => x.path === op.sourcePath) || { name: op.sourcePath.split('/').pop(), path: op.sourcePath };
        attachToHost(f);
      }
      msg.done = true;
      showToast(`Mappy executed ${res.executed} operation(s)`, 'success');
      renderUltraView(stage);
    });
  });

  const body = stage.querySelector('#m4-body');
  body.scrollTop = body.scrollHeight;
}
