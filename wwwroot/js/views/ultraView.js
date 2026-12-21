import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast, showPreviewModal } from '../modals.js';

const chatLog = [
  {
    role: 'agent',
    text: 'I am Mappy, your VFS Agent. Select cards on the left to inject them as context chips, or ask me to find, copy, move, create folders, or attach datasets to Raptor.'
  }
];

export async function renderUltraView(stage) {
  const s = store.state;
  const listing = await api.search('', s.q, s.ext);
  const files = listing.files || [];
  const selSet = new Set(s.selected);

  stage.innerHTML = `
    <div class="ultra-layout">
      <aside class="ultra-rail">
        <div class="sidebar-section-title">Quick Filters</div>
        <button class="tree-node-btn ${!s.q && !s.ext ? 'active' : ''}" data-u-filter="" data-u-ext="" type="button">All Datasets <span class="hds-tag">${files.length}</span></button>
        <button class="tree-node-btn ${s.ext === 'geojson' ? 'active' : ''}" data-u-filter="" data-u-ext="geojson" type="button">GeoJSON Layers</button>
        <button class="tree-node-btn ${s.ext === 'parquet' ? 'active' : ''}" data-u-filter="" data-u-ext="parquet" type="button">GeoParquet</button>
        <button class="tree-node-btn ${s.q === 'hormuz' ? 'active' : ''}" data-u-filter="hormuz" data-u-ext="" type="button">Hormuz Watch</button>
        <button class="tree-node-btn ${s.q === 'norfolk' ? 'active' : ''}" data-u-filter="norfolk" data-u-ext="" type="button">Norfolk AIS</button>
        <button class="tree-node-btn ${s.ext === 'md' ? 'active' : ''}" data-u-filter="" data-u-ext="md" type="button">Missions & SKILL.md</button>
      </aside>

      <section class="ultra-cards-pane">
        <div class="dialog-toolbar">
          <input class="hds-input" id="ultra-search" placeholder="Filter file cards…" value="${s.q.replace(/"/g, '&quot;')}" style="width:240px;" />
          <div style="display:flex;gap:8px;align-items:center;font-size:12px;color:var(--content-secondary);">
            <span>${files.length} files</span>
            <span>·</span>
            <span class="mono">${formatBytes(listing.totalSizeBytes)}</span>
          </div>
        </div>
        <div class="ultra-cards-grid">
          ${files.map((f) => `
            <div class="ultra-card ${selSet.has(f.path) ? 'selected' : ''}" data-u-card="${f.path}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span style="color:var(--content-accent-subtle)">${iconSvg('file', 15)}</span>
                <span class="hds-tag">${(f.extension || 'file').toUpperCase()}</span>
              </div>
              <strong style="font-size:12.5px;word-break:break-word;">${f.name}</strong>
              <div class="mono" style="font-size:11px;color:var(--content-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${f.path}</div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">
                <span class="mono" style="font-size:11px;">${formatBytes(f.sizeBytes)}</span>
                <button class="hds-btn hds-btn-ghost hds-btn-sm" data-u-preview="${f.path}" type="button">Preview</button>
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      <aside class="mappy-panel">
        <div class="mappy-header">
          <strong style="display:flex;align-items:center;gap:6px;">${iconSvg('sparkle', 16)} Mappy Agent</strong>
          <span class="hds-tag hds-tag-accent">Permission-Gated</span>
        </div>

        <div class="mappy-messages" id="mappy-messages">
          ${chatLog.map((m, idx) => renderMsg(m, idx)).join('')}
        </div>

        <div class="mappy-input-area">
          ${s.selected.length ? `
            <div class="mappy-chips">
              ${s.selected.map((p) => `<span class="hds-tag hds-tag-accent">${p.split('/').pop()}</span>`).join('')}
            </div>
          ` : ''}
          <div style="display:flex;gap:6px;">
            <input class="hds-input" id="mappy-input" placeholder="e.g. attach norfolk, copy geojson to uploads…" style="flex:1;" />
            <button class="hds-btn hds-btn-primary hds-btn-icon" id="mappy-send" type="button" aria-label="Send">${iconSvg('send', 15)}</button>
          </div>
        </div>
      </aside>
    </div>
  `;

  function renderMsg(m, idx) {
    if (m.role === 'user') return `<div class="mappy-msg user">${m.text}</div>`;
    return `
      <div class="mappy-msg agent">
        <div>${m.text}</div>
        ${m.plan ? `
          <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border-subtle);display:flex;flex-direction:column;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:12px;">${m.plan.summary}</strong>
              <span class="hds-tag ${m.plan.riskLevel === 'high' ? 'hds-tag-danger' : 'hds-tag-warn'}">${m.plan.riskLevel}</span>
            </div>
            ${m.plan.operations.map((o) => `<div class="mono" style="font-size:11px;">• ${o.action.toUpperCase()} ${o.sourcePath}</div>`).join('')}
            ${!m.done && m.plan.operations.length ? `
              <div style="display:flex;gap:6px;margin-top:4px;">
                <button class="hds-btn hds-btn-priority hds-btn-sm" data-mappy-exec="${idx}" type="button">${iconSvg('check', 13)} Approve & Execute</button>
                <button class="hds-btn hds-btn-outline hds-btn-sm" data-mappy-cancel="${idx}" type="button">Cancel</button>
              </div>
            ` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }

  stage.querySelectorAll('[data-u-filter]').forEach((b) => {
    b.addEventListener('click', () => store.set({ q: b.getAttribute('data-u-filter'), ext: b.getAttribute('data-u-ext') }));
  });

  let t = null;
  const uSearch = stage.querySelector('#ultra-search');
  uSearch.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => store.set({ q: uSearch.value.trim() }), 220);
  });

  stage.querySelectorAll('[data-u-card]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-u-preview]')) return;
      const p = card.getAttribute('data-u-card');
      const next = new Set(store.state.selected);
      if (next.has(p)) next.delete(p); else next.add(p);
      store.set({ selected: [...next] });
    });
  });

  stage.querySelectorAll('[data-u-preview]').forEach((b) => {
    b.addEventListener('click', () => showPreviewModal(b.getAttribute('data-u-preview')));
  });

  const sendPrompt = async () => {
    const inp = stage.querySelector('#mappy-input');
    const prompt = inp.value.trim();
    if (!prompt) return;
    chatLog.push({ role: 'user', text: prompt });
    try {
      const plan = await api.plan(prompt, '', store.state.selected);
      chatLog.push({ role: 'agent', text: 'Proposed deterministic execution plan:', plan, done: false });
    } catch (err) {
      chatLog.push({ role: 'agent', text: `Error: ${err.message}` });
    }
    renderUltraView(stage);
  };

  stage.querySelector('#mappy-send').addEventListener('click', sendPrompt);
  stage.querySelector('#mappy-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendPrompt(); });

  stage.querySelectorAll('[data-mappy-exec]').forEach((b) => {
    b.addEventListener('click', async () => {
      const msg = chatLog[Number(b.getAttribute('data-mappy-exec'))];
      try {
        const res = await api.executePlan(msg.plan.operations);
        for (const op of msg.plan.operations.filter((o) => o.action === 'attach')) {
          const f = files.find((x) => x.path === op.sourcePath) || { name: op.sourcePath.split('/').pop(), path: op.sourcePath };
          attachToHost(f);
        }
        msg.done = true;
        chatLog.push({ role: 'agent', text: `Executed ${res.executed} operation(s) cleanly.` });
        showToast(`Mappy executed ${res.executed} operation(s)`, 'success');
        store.set({ selected: [] });
      } catch (err) { showToast(err.message, 'error'); }
    });
  });

  stage.querySelectorAll('[data-mappy-cancel]').forEach((b) => {
    b.addEventListener('click', () => {
      const msg = chatLog[Number(b.getAttribute('data-mappy-cancel'))];
      msg.done = true;
      chatLog.push({ role: 'agent', text: 'Plan cancelled. No files were modified.' });
      renderUltraView(stage);
    });
  });

  const msgBox = stage.querySelector('#mappy-messages');
  msgBox.scrollTop = msgBox.scrollHeight;
}
