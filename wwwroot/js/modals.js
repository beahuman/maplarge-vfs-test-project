import { iconSvg, formatBytes } from './icons.js';
import { api } from './api.js';

export function showToast(message, type = 'info') {
  const stack = document.getElementById('toast-stack');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.classList.add('toast-exiting');
    setTimeout(() => el.remove(), 240);
  }, 3600);
}

export function showAttachConfirmationToast(files, onUndo) {
  document.getElementById('vfs-attach-toast')?.remove();
  const el = document.createElement('div');
  el.id = 'vfs-attach-toast';
  el.className = 'attach-toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div class="attach-toast-head">
      <span style="display:inline-flex;flex-shrink:0;">${iconSvg('check', 16)}</span>
      <span>${files.length} Spatially Filtered Dataset${files.length === 1 ? '' : 's'} Attached to Raptor View</span>
    </div>
    <div class="attach-toast-badges">
      ${files.slice(0, 4).map((f) => `<span class="hds-tag mono" style="font-size:0.625rem;">${iconSvg('file', 12)} ${f.name}</span>`).join('')}
    </div>
    <div class="attach-toast-actions">
      <button class="hds-btn hds-btn-outline" id="attach-toast-undo" type="button">Undo Attach</button>
      <button class="hds-btn hds-btn-primary" id="attach-toast-done" type="button">Done</button>
    </div>
  `;
  document.body.appendChild(el);
  const dismiss = () => {
    el.classList.add('toast-exiting');
    setTimeout(() => el.remove(), 240);
  };
  el.querySelector('#attach-toast-undo')?.addEventListener('click', () => {
    onUndo?.();
    dismiss();
  });
  el.querySelector('#attach-toast-done')?.addEventListener('click', dismiss);
}

function openModal(html, wide = false) {
  const root = document.getElementById('modal-root');
  root.classList.remove('hidden');
  root.innerHTML = `<div class="modal-card ${wide ? 'wide' : ''}">${html}</div>`;
  const close = () => {
    root.classList.add('hidden');
    root.innerHTML = '';
  };
  root.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', close));
  return { root, close };
}

export function showOnboardingModal(onSelect) {
  const { root, close } = openModal(`
    <div class="modal-head">
      <span>Choose VFS Modality</span>
      <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" data-close-modal type="button">${iconSvg('x', 15)}</button>
    </div>
    <div class="modal-body">
      <p style="margin:0;color:var(--content-secondary);font-size:0.8125rem;">
        One Virtual File System across four cognitive workflows. You can switch modalities anytime in the header.
      </p>
      <div class="onboard-grid">
        <button class="onboard-opt" data-pick-mode="dialog" type="button">
          <strong style="display:flex;align-items:center;gap:0.375rem;">${iconSvg('table', 16)} Option 1 · Dialog Table + Bulk Ops</strong>
          <span style="font-size:0.75rem;color:var(--content-secondary)">High-density file table, tree, CRUD, and deterministic diff-checked AI staging.</span>
        </button>
        <button class="onboard-opt" data-pick-mode="spatial" type="button">
          <strong style="display:flex;align-items:center;gap:0.375rem;">${iconSvg('mapPin', 16)} Option 2 · Geo-Temporal Explorer</strong>
          <span style="font-size:0.75rem;color:var(--content-secondary)">Draw a bounding box on the map and scrub ingest time to filter datasets.</span>
        </button>
        <button class="onboard-opt" data-pick-mode="galaxy" type="button">
          <strong style="display:flex;align-items:center;gap:0.375rem;">${iconSvg('graph', 16)} Option 3 · Semantic File Galaxy</strong>
          <span style="font-size:0.75rem;color:var(--content-secondary)">Force-clustered knowledge graph revealing dataset, config, and SKILL.md links.</span>
        </button>
        <button class="onboard-opt" data-pick-mode="ultra" type="button">
          <strong style="display:flex;align-items:center;gap:0.375rem;">${iconSvg('sparkle', 16)} Option 4 · Mappy Agentic Ultra</strong>
          <span style="font-size:0.75rem;color:var(--content-secondary)">Conversational agent chat + file cards with explicit execution approval.</span>
        </button>
      </div>
    </div>
  `);

  root.querySelectorAll('[data-pick-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-pick-mode');
      localStorage.setItem('vfs_onboarded', '1');
      close();
      onSelect(mode);
    });
  });
}

export function showPromptModal({ title, label, initialValue = '', placeholder = '', confirmText = 'Confirm' }) {
  return new Promise((resolve) => {
    const { root, close } = openModal(`
      <div class="modal-head">
        <span>${title}</span>
        <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" data-close-modal type="button">${iconSvg('x', 15)}</button>
      </div>
      <div class="modal-body">
        <label style="font-size:0.75rem;color:var(--content-secondary)">${label}</label>
        <input class="hds-input" id="modal-prompt-input" value="${initialValue.replace(/"/g, '&quot;')}" placeholder="${placeholder}" />
        <div id="modal-prompt-err" style="color:var(--status-danger-content);font-size:0.75rem;display:none"></div>
      </div>
      <div class="modal-foot">
        <button class="hds-btn hds-btn-outline" data-close-modal type="button">Cancel</button>
        <button class="hds-btn hds-btn-primary" id="modal-prompt-ok" type="button">${confirmText}</button>
      </div>
    `);
    const inp = root.querySelector('#modal-prompt-input');
    const err = root.querySelector('#modal-prompt-err');
    inp.focus();
    inp.select();

    const submit = () => {
      const v = inp.value.trim();
      if (!v || /[\/\\]|\.\./.test(v)) {
        err.textContent = 'Enter a valid name without slashes or "..".';
        err.style.display = 'block';
        return;
      }
      close();
      resolve(v);
    };
    root.querySelector('#modal-prompt-ok').addEventListener('click', submit);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    root.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', () => resolve(null)));
  });
}

export function showDeleteConfirmModal(items) {
  const totalBytes = items.reduce((s, it) => s + (it.sizeBytes || 0), 0);
  return new Promise((resolve) => {
    const { root, close } = openModal(`
      <div class="modal-head">
        <span>Confirm Permanent Delete</span>
        <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" data-close-modal type="button">${iconSvg('x', 15)}</button>
      </div>
      <div class="modal-body">
        <p style="margin:0">Delete <strong>${items.length}</strong> selected item(s) (${formatBytes(totalBytes)})?</p>
        <div style="max-height:8.75rem;overflow:auto;border:1px solid var(--border-subtle);border-radius:var(--shape-card);padding:0.5rem;font-size:0.75rem;" class="mono">
          ${items.map((it) => `<div>${it.path}</div>`).join('')}
        </div>
      </div>
      <div class="modal-foot">
        <button class="hds-btn hds-btn-outline" data-close-modal type="button">Cancel</button>
        <button class="hds-btn hds-btn-danger" id="modal-del-ok" type="button">Delete Permanently</button>
      </div>
    `);
    root.querySelector('#modal-del-ok').addEventListener('click', () => { close(); resolve(true); });
    root.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', () => resolve(false)));
  });
}

export async function showMoveCopyModal(actionLabel, count) {
  const tree = await api.tree();
  const flat = [];
  function walk(node, depth = 0) {
    flat.push({ name: node.name, path: node.path, depth });
    for (const ch of node.children || []) walk(ch, depth + 1);
  }
  walk(tree);

  let selectedDest = flat[0]?.path ?? '';

  return new Promise((resolve) => {
    const { root, close } = openModal(`
      <div class="modal-head">
        <span>${actionLabel} ${count} item(s) to…</span>
        <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" data-close-modal type="button">${iconSvg('x', 15)}</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:0.75rem;color:#b8bec2;">
          <span>Select destination folder:</span>
          <span class="mono" id="modal-dest-readout" style="color:#fff200;">/${selectedDest || 'home'}</span>
        </div>
        <div class="folder-tree-list" role="listbox" aria-label="Destination folder tree">
          ${flat.map((f, idx) => `
            <button class="folder-tree-item ${idx === 0 ? 'selected' : ''}" data-dest-path="${f.path}" style="padding-left:${0.5 + f.depth * 1}rem;" type="button">
              <span style="color:#fff200;display:inline-flex;flex-shrink:0;">${iconSvg('folder', 14)}</span>
              <span>${f.name}</span>
              <span style="margin-left:auto;color:#696c6e;font-size:0.6875rem;">/${f.path || 'home'}</span>
            </button>
          `).join('')}
        </div>
        <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.75rem;color:#b8bec2;">
          <input type="checkbox" id="modal-dest-overwrite" />
          Overwrite if destination already has an item with the same name
        </label>
      </div>
      <div class="modal-foot">
        <button class="hds-btn hds-btn-outline" data-close-modal type="button">Cancel</button>
        <button class="hds-btn hds-btn-primary" id="modal-dest-ok" type="button">${actionLabel} Here</button>
      </div>
    `);
    root.querySelectorAll('[data-dest-path]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDest = btn.getAttribute('data-dest-path');
        root.querySelectorAll('[data-dest-path]').forEach((x) => x.classList.remove('selected'));
        btn.classList.add('selected');
        root.querySelector('#modal-dest-readout').textContent = `/${selectedDest || 'home'}`;
      });
    });
    root.querySelector('#modal-dest-ok').addEventListener('click', () => {
      const destinationFolder = selectedDest;
      const overwrite = root.querySelector('#modal-dest-overwrite').checked;
      close();
      resolve({ destinationFolder, overwrite });
    });
    root.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', () => resolve(null)));
  });
}

export async function showPreviewModal(filePath) {
  try {
    const data = await api.preview(filePath);
    openModal(`
      <div class="modal-head">
        <span>${data.name} <span class="hds-tag">${formatBytes(data.sizeBytes)}</span></span>
        <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" data-close-modal type="button">${iconSvg('x', 15)}</button>
      </div>
      <div class="modal-body">
        <div class="mono" style="font-size:0.6875rem;color:var(--content-tertiary)">${data.path}${data.truncated ? ' (truncated to 64 KB)' : ''}</div>
        <pre class="preview-pre">${data.content.replace(/</g, '&lt;')}</pre>
      </div>
      <div class="modal-foot">
        <a class="hds-btn hds-btn-primary" href="${api.downloadUrl(data.path)}" download>${iconSvg('download', 14)} Download</a>
        <button class="hds-btn hds-btn-outline" data-close-modal type="button">Close</button>
      </div>
    `, true);
  } catch (err) {
    showToast(`Preview failed: ${err.message}`, 'error');
  }
}
