import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast, showPromptModal, showDeleteConfirmModal, showMoveCopyModal, showPreviewModal } from '../modals.js';

let sortBy = 'name';
let sortDir = 1;
let opsOpen = true;
let activePlan = null;

export async function renderDialogView(stage) {
  const s = store.state;
  const [tree, listing] = await Promise.all([
    api.tree(),
    s.q || s.ext ? api.search(s.path, s.q, s.ext) : api.browse(s.path)
  ]);

  const items = [
    ...listing.folders.map((f) => ({ ...f, kind: 'folder', extension: '', sizeBytes: 0, tags: ['folder'] })),
    ...listing.files.map((f) => ({ ...f, kind: 'file' }))
  ];

  items.sort((a, b) => {
    if (a.kind !== b.kind && sortBy === 'name') return a.kind === 'folder' ? -1 : 1;
    const av = a[sortBy] ?? '';
    const bv = b[sortBy] ?? '';
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sortDir;
    return String(av).localeCompare(String(bv)) * sortDir;
  });

  const selSet = new Set(s.selected);
  const selectedItems = items.filter((it) => selSet.has(it.path));

  const flatTree = [];
  function walkTree(node, depth = 0) {
    flatTree.push({ name: node.name, path: node.path, fileCount: node.fileCount, depth });
    for (const ch of node.children || []) walkTree(ch, depth + 1);
  }
  walkTree(tree);

  const crumbs = s.path ? s.path.split('/').filter(Boolean) : [];

  stage.innerHTML = `
    <div class="dialog-layout ${opsOpen ? 'with-ops' : ''}">
      <aside class="vfs-sidebar">
        <div class="sidebar-section-title">Directories</div>
        ${flatTree.map((n) => `
          <button class="tree-node-btn ${s.path === n.path ? 'active' : ''}" data-nav-path="${n.path}" style="padding-left:${8 + n.depth * 14}px" type="button">
            <span style="display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              ${iconSvg('folder', 14)} <span>${n.name}</span>
            </span>
            <span class="hds-tag">${n.fileCount}</span>
          </button>
        `).join('')}
      </aside>

      <section class="dialog-main">
        <div class="dialog-toolbar">
          <div class="toolbar-group">
            <div style="position:relative;display:flex;align-items:center;">
              <input class="hds-input" id="dialog-search" placeholder="Search files or tags…" value="${s.q.replace(/"/g, '&quot;')}" style="width:210px;padding-left:28px;" />
              <span style="position:absolute;left:8px;color:var(--content-tertiary);pointer-events:none;">${iconSvg('search', 14)}</span>
            </div>
            <select class="hds-select" id="dialog-ext-filter" aria-label="Filter by extension">
              <option value="">All types</option>
              ${['geojson', 'csv', 'json', 'parquet', 'tif', 'pmtiles', 'md'].map((e) => `<option value="${e}" ${s.ext === e ? 'selected' : ''}>.${e}</option>`).join('')}
            </select>
            ${s.q || s.ext ? `<button class="hds-btn hds-btn-ghost hds-btn-sm" id="dialog-clear-search" type="button">Clear</button>` : ''}
          </div>

          <div class="toolbar-group">
            <label class="hds-btn hds-btn-primary hds-btn-sm" style="cursor:pointer;">
              ${iconSvg('upload', 14)} Upload
              <input type="file" id="dialog-upload-input" multiple hidden />
            </label>
            <button class="hds-btn hds-btn-outline hds-btn-sm" id="dialog-mkdir-btn" type="button">${iconSvg('plus', 14)} Folder</button>
            <button class="hds-btn hds-btn-outline hds-btn-sm" id="dialog-move-btn" ${selectedItems.length ? '' : 'disabled'} type="button">${iconSvg('move', 14)} Move</button>
            <button class="hds-btn hds-btn-outline hds-btn-sm" id="dialog-copy-btn" ${selectedItems.length ? '' : 'disabled'} type="button">${iconSvg('copy', 14)} Copy</button>
            <button class="hds-btn hds-btn-outline hds-btn-sm" id="dialog-rename-btn" ${selectedItems.length === 1 ? '' : 'disabled'} type="button">${iconSvg('edit', 14)} Rename</button>
            <button class="hds-btn hds-btn-danger hds-btn-sm" id="dialog-del-btn" ${selectedItems.length ? '' : 'disabled'} type="button">${iconSvg('trash', 14)} Delete</button>
            <button class="hds-btn hds-btn-priority hds-btn-sm" id="dialog-attach-btn" ${selectedItems.some((i) => i.kind === 'file') ? '' : 'disabled'} type="button">${iconSvg('layers', 14)} Attach to ${s.host === 'raptor' ? 'Raptor' : 'Studio'}</button>
            <button class="hds-btn hds-btn-outline hds-btn-sm" id="dialog-toggle-ops" type="button">${iconSvg('sparkle', 14)} AI Bulk Ops</button>
          </div>
        </div>

        <div class="breadcrumbs">
          <div class="crumb-list">
            <button class="crumb-btn" data-nav-path="" type="button">Home</button>
            ${crumbs.map((seg, i) => {
              const target = crumbs.slice(0, i + 1).join('/');
              return `<span style="color:var(--content-tertiary)">/</span><button class="crumb-btn" data-nav-path="${target}" type="button">${seg}</button>`;
            }).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:8px;color:var(--content-secondary);">
            <span>${listing.folderCount} folders</span>
            <span>·</span>
            <span>${listing.fileCount} files</span>
            <span>·</span>
            <span class="mono">${formatBytes(listing.totalSizeBytes)}</span>
          </div>
        </div>

        <div class="table-wrap">
          ${items.length === 0 ? `
            <div style="padding:48px;text-align:center;color:var(--content-secondary);">
              <p style="margin:0 0 10px;">No folders or files match this view.</p>
              ${s.q || s.ext ? `<button class="hds-btn hds-btn-outline hds-btn-sm" id="empty-clear-btn" type="button">Clear Search & Filters</button>` : ''}
            </div>
          ` : `
            <table class="vfs-table">
              <thead>
                <tr>
                  <th style="width:32px;"><input type="checkbox" id="dialog-select-all" ${selectedItems.length && selectedItems.length === items.length ? 'checked' : ''} aria-label="Select all" /></th>
                  <th data-sort="name">Name</th>
                  <th data-sort="extension">Type</th>
                  <th data-sort="sizeBytes">Size</th>
                  <th data-sort="modifiedUtc">Modified</th>
                  <th style="width:120px;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${items.map((it) => `
                  <tr class="${selSet.has(it.path) ? 'selected' : ''}">
                    <td><input type="checkbox" class="row-check" data-path="${it.path}" ${selSet.has(it.path) ? 'checked' : ''} /></td>
                    <td>
                      <div class="name-cell" data-open-path="${it.path}" data-open-kind="${it.kind}">
                        <span style="color:${it.kind === 'folder' ? 'var(--interactive-priority-default)' : 'var(--content-accent-subtle)'}">${iconSvg(it.kind === 'folder' ? 'folder' : 'file', 16)}</span>
                        <span>${it.name}</span>
                      </div>
                    </td>
                    <td><span class="hds-tag">${it.kind === 'folder' ? 'DIR' : (it.extension || 'FILE').toUpperCase()}</span></td>
                    <td class="mono">${it.kind === 'folder' ? `${it.itemCount} items` : formatBytes(it.sizeBytes)}</td>
                    <td class="mono">${new Date(it.modifiedUtc).toLocaleDateString()}</td>
                    <td>
                      <div style="display:flex;gap:4px;">
                        ${it.kind === 'file' ? `
                          <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" data-preview="${it.path}" title="Preview" type="button">${iconSvg('eye', 14)}</button>
                          <a class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" href="${api.downloadUrl(it.path)}" download title="Download">${iconSvg('download', 14)}</a>
                        ` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `}
        </div>
      </section>

      ${opsOpen ? `
        <aside class="ops-drawer">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <strong style="display:flex;align-items:center;gap:6px;">${iconSvg('sparkle', 15)} AI Staging & Bulk Ops</strong>
            <span class="hds-tag hds-tag-accent">Diff-Checked</span>
          </div>
          <p style="margin:0;font-size:12px;color:var(--content-secondary);">
            Describe a batch file action (e.g. <code>move geojson to archive</code>, <code>copy csv to uploads</code>, <code>attach norfolk</code>). Nothing executes until you review and approve.
          </p>
          <textarea class="hds-input" id="ops-prompt" rows="3" style="height:auto;padding:8px;" placeholder="e.g. copy all geojson files to uploads">${activePlan?.prompt || ''}</textarea>
          <div style="display:flex;gap:6px;">
            <button class="hds-btn hds-btn-primary hds-btn-sm" id="ops-generate-btn" type="button" style="flex:1;">Generate Plan</button>
            ${activePlan ? `<button class="hds-btn hds-btn-ghost hds-btn-sm" id="ops-cancel-plan" type="button">Cancel</button>` : ''}
          </div>
          ${activePlan ? `
            <div style="border-top:1px solid var(--border-subtle);padding-top:10px;display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:12px;font-weight:600;">${activePlan.summary}</span>
                <span class="hds-tag ${activePlan.riskLevel === 'high' ? 'hds-tag-danger' : 'hds-tag-warn'}">${activePlan.riskLevel}</span>
              </div>
              ${activePlan.operations.map((op, i) => `
                <label class="ops-plan-item">
                  <input type="checkbox" class="op-toggle" data-op-idx="${i}" ${op.selected ? 'checked' : ''} />
                  <div style="min-width:0;flex:1;">
                    <div><strong>${op.action.toUpperCase()}</strong> · <span class="mono">${op.sourcePath}</span></div>
                    <div style="color:var(--content-secondary)">${op.reason}</div>
                  </div>
                </label>
              `).join('')}
              <button class="hds-btn hds-btn-priority hds-btn-sm" id="ops-execute-btn" ${activePlan.operations.some((o) => o.selected) ? '' : 'disabled'} type="button">
                ${iconSvg('check', 14)} Approve & Execute
              </button>
            </div>
          ` : ''}
        </aside>
      ` : ''}
    </div>
  `;

  stage.querySelectorAll('[data-nav-path]').forEach((b) => {
    b.addEventListener('click', () => store.set({ path: b.getAttribute('data-nav-path'), selected: [], q: '' }));
  });

  const searchInp = stage.querySelector('#dialog-search');
  let timer = null;
  searchInp.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => store.set({ q: searchInp.value.trim(), selected: [] }), 220);
  });

  stage.querySelector('#dialog-ext-filter').addEventListener('change', (e) => {
    store.set({ ext: e.target.value, selected: [] });
  });

  stage.querySelector('#dialog-clear-search')?.addEventListener('click', () => store.set({ q: '', ext: '', selected: [] }));
  stage.querySelector('#empty-clear-btn')?.addEventListener('click', () => store.set({ q: '', ext: '', selected: [] }));

  stage.querySelectorAll('[data-sort]').forEach((th) => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-sort');
      if (sortBy === col) sortDir *= -1; else { sortBy = col; sortDir = 1; }
      renderDialogView(stage);
    });
  });

  stage.querySelector('#dialog-select-all')?.addEventListener('change', (e) => {
    store.set({ selected: e.target.checked ? items.map((i) => i.path) : [] });
  });

  stage.querySelectorAll('.row-check').forEach((cb) => {
    cb.addEventListener('change', () => {
      const p = cb.getAttribute('data-path');
      const next = new Set(store.state.selected);
      if (cb.checked) next.add(p); else next.delete(p);
      store.set({ selected: [...next] });
    });
  });

  stage.querySelectorAll('[data-open-path]').forEach((el) => {
    el.addEventListener('dblclick', () => {
      const p = el.getAttribute('data-open-path');
      const k = el.getAttribute('data-open-kind');
      if (k === 'folder') store.set({ path: p, selected: [], q: '' });
      else showPreviewModal(p);
    });
  });

  stage.querySelectorAll('[data-preview]').forEach((b) => {
    b.addEventListener('click', () => showPreviewModal(b.getAttribute('data-preview')));
  });

  stage.querySelector('#dialog-upload-input').addEventListener('change', async (e) => {
    if (!e.target.files?.length) return;
    try {
      const res = await api.upload(s.path, e.target.files);
      showToast(`Uploaded ${res.uploaded.length} file(s)`, 'success');
      renderDialogView(stage);
    } catch (err) {
      showToast(`Upload failed: ${err.message}`, 'error');
    }
  });

  stage.querySelector('#dialog-mkdir-btn').addEventListener('click', async () => {
    const name = await showPromptModal({ title: 'Create Folder', label: 'Folder name', placeholder: 'e.g. mission-q1', confirmText: 'Create' });
    if (!name) return;
    try {
      await api.createFolder(s.path, name);
      showToast(`Created folder '${name}'`, 'success');
      renderDialogView(stage);
    } catch (err) { showToast(err.message, 'error'); }
  });

  stage.querySelector('#dialog-rename-btn').addEventListener('click', async () => {
    const target = selectedItems[0];
    if (!target) return;
    const newName = await showPromptModal({ title: 'Rename Item', label: 'New name', initialValue: target.name, confirmText: 'Rename' });
    if (!newName || newName === target.name) return;
    try {
      await api.rename(target.path, newName);
      showToast(`Renamed to '${newName}'`, 'success');
      store.set({ selected: [] });
    } catch (err) { showToast(err.message, 'error'); }
  });

  stage.querySelector('#dialog-move-btn').addEventListener('click', async () => {
    const pick = await showMoveCopyModal('Move', selectedItems.length);
    if (!pick) return;
    try {
      const res = await api.move(selectedItems.map((i) => i.path), pick.destinationFolder, pick.overwrite);
      if (res.errors?.length) showToast(res.errors[0], 'warn');
      else showToast(`Moved ${res.moved} item(s)`, 'success');
      store.set({ selected: [] });
    } catch (err) { showToast(err.message, 'error'); }
  });

  stage.querySelector('#dialog-copy-btn').addEventListener('click', async () => {
    const pick = await showMoveCopyModal('Copy', selectedItems.length);
    if (!pick) return;
    try {
      const res = await api.copy(selectedItems.map((i) => i.path), pick.destinationFolder, pick.overwrite);
      showToast(`Copied ${res.copied} item(s)`, 'success');
      store.set({ selected: [] });
    } catch (err) { showToast(err.message, 'error'); }
  });

  stage.querySelector('#dialog-del-btn').addEventListener('click', async () => {
    const ok = await showDeleteConfirmModal(selectedItems);
    if (!ok) return;
    try {
      const res = await api.remove(selectedItems.map((i) => i.path));
      showToast(`Deleted ${res.deleted} item(s)`, 'success');
      store.set({ selected: [] });
    } catch (err) { showToast(err.message, 'error'); }
  });

  stage.querySelector('#dialog-attach-btn').addEventListener('click', () => {
    const filesOnly = selectedItems.filter((i) => i.kind === 'file');
    filesOnly.forEach((f) => attachToHost(f));
    showToast(`Attached ${filesOnly.length} dataset(s) to ${s.host === 'raptor' ? 'Raptor' : 'Studio'}`, 'success');
  });

  stage.querySelector('#dialog-toggle-ops').addEventListener('click', () => {
    opsOpen = !opsOpen;
    renderDialogView(stage);
  });

  if (opsOpen) {
    stage.querySelector('#ops-generate-btn').addEventListener('click', async () => {
      const prompt = stage.querySelector('#ops-prompt').value.trim();
      if (!prompt) return;
      try {
        activePlan = await api.plan(prompt, s.path, s.selected);
        renderDialogView(stage);
      } catch (err) { showToast(err.message, 'error'); }
    });
    stage.querySelector('#ops-cancel-plan')?.addEventListener('click', () => { activePlan = null; renderDialogView(stage); });
    stage.querySelectorAll('.op-toggle').forEach((cb) => {
      cb.addEventListener('change', () => {
        activePlan.operations[Number(cb.getAttribute('data-op-idx'))].selected = cb.checked;
        renderDialogView(stage);
      });
    });
    stage.querySelector('#ops-execute-btn')?.addEventListener('click', async () => {
      try {
        const execOps = activePlan.operations.filter((o) => o.selected);
        const res = await api.executePlan(execOps);
        for (const op of execOps.filter((o) => o.action === 'attach')) {
          const f = items.find((i) => i.path === op.sourcePath) || { name: op.sourcePath.split('/').pop(), path: op.sourcePath };
          attachToHost(f);
        }
        showToast(`Executed ${res.executed} operation(s)`, res.errors?.length ? 'warn' : 'success');
        activePlan = null;
        store.set({ selected: [] });
      } catch (err) { showToast(err.message, 'error'); }
    });
  }
}
