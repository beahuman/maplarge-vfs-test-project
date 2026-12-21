import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast, showPromptModal, showDeleteConfirmModal, showMoveCopyModal, showPreviewModal } from '../modals.js';

let opsOpen = false;
let activePlan = null;

const FAVORITES = [
  { label: 'California Insurance', path: 'datasets/california-insurance' },
  { label: 'AIS Maritime Feeds', path: 'datasets/ais-maritime' },
  { label: 'Radar & GeoTIFF', path: 'datasets/sar-imagery' },
  { label: 'GeoParquet Partitions', path: 'datasets/geoparquet' }
];

const BUCKETS = [
  { label: '/prod/raptor/', path: 'raptor-layers' },
  { label: '/prod/configs/', path: 'configs' },
  { label: '/prod/missions/', path: 'missions' },
  { label: '/prod/skills/', path: 'skills' },
  { label: '/archive/2025/', path: 'archive' }
];

export async function renderDialogView(stage) {
  const s = store.state;
  const listing = s.q || s.ext ? await api.search(s.path, s.q, s.ext) : await api.browse(s.path);

  const items = [
    ...listing.folders.map((f) => ({ ...f, kind: 'folder', extension: 'DIR', sizeBytes: 0 })),
    ...listing.files.map((f) => ({ ...f, kind: 'file' }))
  ];
  const selSet = new Set(s.selected);
  const selectedItems = items.filter((it) => selSet.has(it.path));

  stage.innerHTML = `
    <div class="m1-modal ${opsOpen ? 'with-ops' : ''}">
      <aside class="m1-sidebar">
        <div class="m1-sec-lbl">Favorites</div>
        ${FAVORITES.map((f) => `
          <button class="m1-nav-btn ${s.path === f.path ? 'active' : ''}" data-m1-path="${f.path}" type="button">
            ${iconSvg('sparkle', 13)} <span>${f.label}</span>
          </button>
        `).join('')}

        <div class="m1-sec-lbl" style="margin-top:8px;">Mounted Buckets</div>
        <button class="m1-nav-btn ${s.path === '' ? 'active' : ''}" data-m1-path="" type="button">
          ${iconSvg('folder', 13)} <span>/home/</span>
        </button>
        ${BUCKETS.map((b) => `
          <button class="m1-nav-btn ${s.path === b.path ? 'active' : ''}" data-m1-path="${b.path}" type="button">
            ${iconSvg('folder', 13)} <span class="mono" style="font-size:11.5px;">${b.label}</span>
          </button>
        `).join('')}
      </aside>

      <section class="m1-main">
        <div class="m1-topbar">
          <div style="position:relative;flex:1;display:flex;align-items:center;">
            <input class="hds-input" id="m1-search" style="width:100%;padding-left:30px;" placeholder="Search ${listing.fileCount + listing.folderCount} items in /${s.path || 'home'}…" value="${s.q.replace(/"/g, '&quot;')}" />
            <span style="position:absolute;left:9px;color:#939698;pointer-events:none;">${iconSvg('search', 14)}</span>
          </div>
          <label class="hds-btn hds-btn-outline hds-btn-sm" style="cursor:pointer;">
            ${iconSvg('upload', 14)} Upload
            <input type="file" id="m1-upload" multiple hidden />
          </label>
          <button class="hds-btn hds-btn-outline hds-btn-sm" id="m1-mkdir" type="button">${iconSvg('plus', 14)} New Folder</button>
          <button class="hds-btn hds-btn-priority hds-btn-sm" id="m1-ops-btn" type="button">${iconSvg('sparkle', 14)} AI Bulk Ops</button>
        </div>

        ${selectedItems.length ? `
          <div style="padding:6px 16px;background:#14181c;border-bottom:1px solid #222629;display:flex;align-items:center;justify-content:space-between;font-size:12px;">
            <span><strong>${selectedItems.length}</strong> selected (${formatBytes(selectedItems.reduce((a, b) => a + b.sizeBytes, 0))})</span>
            <div style="display:flex;gap:6px;">
              <button class="hds-btn hds-btn-primary hds-btn-sm" id="m1-attach" type="button">Attach to Raptor</button>
              <button class="hds-btn hds-btn-outline hds-btn-sm" id="m1-move" type="button">Move</button>
              <button class="hds-btn hds-btn-outline hds-btn-sm" id="m1-copy" type="button">Copy</button>
              ${selectedItems.length === 1 ? `<button class="hds-btn hds-btn-outline hds-btn-sm" id="m1-rename" type="button">Rename</button>` : ''}
              <button class="hds-btn hds-btn-danger hds-btn-sm" id="m1-delete" type="button">Delete</button>
            </div>
          </div>
        ` : ''}

        <div class="m1-table-wrap">
          <table class="m1-table">
            <tbody>
              ${items.length === 0 ? `
                <tr><td colspan="5" style="text-align:center;padding:36px;color:#939698;">Empty directory or no search matches.</td></tr>
              ` : items.map((it) => `
                <tr class="${selSet.has(it.path) ? 'selected' : ''}">
                  <td style="width:30px;"><input type="checkbox" class="m1-check" data-path="${it.path}" ${selSet.has(it.path) ? 'checked' : ''} /></td>
                  <td>
                    <div style="display:flex;align-items:center;gap:8px;cursor:pointer;" data-open="${it.path}" data-kind="${it.kind}">
                      <span style="color:${it.kind === 'folder' ? '#fff200' : '#7dc8ec'}">${iconSvg(it.kind === 'folder' ? 'folder' : 'file', 15)}</span>
                      <span style="font-weight:500;">${it.name}</span>
                    </div>
                  </td>
                  <td><span style="color:#fff200;font-size:11.5px;font-weight:600;">${(it.extension || 'FILE').toUpperCase()}</span></td>
                  <td class="mono" style="font-size:12px;color:#b8bec2;">${it.kind === 'folder' ? `${it.itemCount} items` : formatBytes(it.sizeBytes)}</td>
                  <td class="mono" style="font-size:11.5px;color:#939698;">${new Date(it.modifiedUtc).toLocaleDateString()}</td>
                  <td style="width:92px;">
                    <div style="display:flex;gap:4px;justify-content:flex-end;">
                      ${it.kind === 'file' ? `
                        <a class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" href="${api.downloadUrl(it.path)}" download title="Download">${iconSvg('download', 13)}</a>
                        <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" data-m1-preview="${it.path}" title="Preview" type="button">${iconSvg('eye', 13)}</button>
                      ` : ''}
                      <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" data-m1-del-one="${it.path}" title="Delete" type="button" style="color:#fca5a5;">${iconSvg('trash', 13)}</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>

      ${opsOpen ? `
        <aside style="background:#0c0f12;border-left:1px solid #222629;padding:12px;display:flex;flex-direction:column;gap:8px;overflow-y:auto;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:12.5px;color:#fff200;">AI Bulk Ops · Diff Plan</strong>
            <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" id="m1-ops-close" type="button">${iconSvg('x', 13)}</button>
          </div>
          <textarea class="hds-input" id="m1-ops-prompt" rows="3" style="height:auto;padding:8px;" placeholder="e.g. copy geojson to uploads">${activePlan?.prompt || ''}</textarea>
          <button class="hds-btn hds-btn-primary hds-btn-sm" id="m1-ops-gen" type="button">Generate Diff Plan</button>
          ${activePlan ? `
            <div style="font-size:11.5px;color:#b8bec2;">${activePlan.summary}</div>
            ${activePlan.operations.map((o, i) => `
              <label style="display:flex;gap:6px;padding:6px;background:#14181c;border:1px solid #2a2e32;border-radius:6px;font-size:11px;">
                <input type="checkbox" class="m1-op-cb" data-idx="${i}" ${o.selected ? 'checked' : ''} />
                <span><strong>${o.action.toUpperCase()}</strong> ${o.sourcePath}</span>
              </label>
            `).join('')}
            <button class="hds-btn hds-btn-priority hds-btn-sm" id="m1-ops-exec" type="button">Approve &amp; Execute</button>
          ` : ''}
        </aside>
      ` : ''}
    </div>
  `;

  stage.querySelectorAll('[data-m1-path]').forEach((b) => {
    b.addEventListener('click', () => store.set({ path: b.getAttribute('data-m1-path'), selected: [], q: '' }));
  });

  let timer = null;
  const search = stage.querySelector('#m1-search');
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => store.set({ q: search.value.trim(), selected: [] }), 220);
  });

  stage.querySelectorAll('.m1-check').forEach((cb) => {
    cb.addEventListener('change', () => {
      const p = cb.getAttribute('data-path');
      const next = new Set(store.state.selected);
      if (cb.checked) next.add(p); else next.delete(p);
      store.set({ selected: [...next] });
    });
  });

  stage.querySelectorAll('[data-open]').forEach((el) => {
    el.addEventListener('dblclick', () => {
      const p = el.getAttribute('data-open');
      if (el.getAttribute('data-kind') === 'folder') store.set({ path: p, selected: [], q: '' });
      else showPreviewModal(p);
    });
  });

  stage.querySelectorAll('[data-m1-preview]').forEach((b) => {
    b.addEventListener('click', () => showPreviewModal(b.getAttribute('data-m1-preview')));
  });

  stage.querySelectorAll('[data-m1-del-one]').forEach((b) => {
    b.addEventListener('click', async () => {
      const p = b.getAttribute('data-m1-del-one');
      const item = items.find((i) => i.path === p) || { path: p, sizeBytes: 0 };
      if (await showDeleteConfirmModal([item])) {
        await api.remove([p]);
        showToast(`Deleted '${p}'`, 'success');
        store.set({ selected: [] });
      }
    });
  });

  stage.querySelector('#m1-upload').addEventListener('change', async (e) => {
    if (!e.target.files?.length) return;
    const res = await api.upload(s.path, e.target.files);
    showToast(`Uploaded ${res.uploaded.length} file(s)`, 'success');
    renderDialogView(stage);
  });

  stage.querySelector('#m1-mkdir').addEventListener('click', async () => {
    const name = await showPromptModal({ title: 'New Folder', label: 'Folder name', placeholder: 'e.g. wildfire-runs', confirmText: 'Create' });
    if (!name) return;
    await api.createFolder(s.path, name);
    showToast(`Created '${name}'`, 'success');
    renderDialogView(stage);
  });

  stage.querySelector('#m1-attach')?.addEventListener('click', () => {
    const files = selectedItems.filter((i) => i.kind === 'file');
    files.forEach((f) => attachToHost(f));
    showToast(`Attached ${files.length} layer(s) to Raptor`, 'success');
  });
  stage.querySelector('#m1-rename')?.addEventListener('click', async () => {
    const t = selectedItems[0];
    const n = await showPromptModal({ title: 'Rename', label: 'New name', initialValue: t.name, confirmText: 'Rename' });
    if (n && n !== t.name) { await api.rename(t.path, n); store.set({ selected: [] }); }
  });
  stage.querySelector('#m1-move')?.addEventListener('click', async () => {
    const pick = await showMoveCopyModal('Move', selectedItems.length);
    if (pick) { await api.move(selectedItems.map((i) => i.path), pick.destinationFolder, pick.overwrite); store.set({ selected: [] }); }
  });
  stage.querySelector('#m1-copy')?.addEventListener('click', async () => {
    const pick = await showMoveCopyModal('Copy', selectedItems.length);
    if (pick) { await api.copy(selectedItems.map((i) => i.path), pick.destinationFolder, pick.overwrite); store.set({ selected: [] }); }
  });
  stage.querySelector('#m1-delete')?.addEventListener('click', async () => {
    if (await showDeleteConfirmModal(selectedItems)) { await api.remove(selectedItems.map((i) => i.path)); store.set({ selected: [] }); }
  });

  stage.querySelector('#m1-ops-btn').addEventListener('click', () => { opsOpen = !opsOpen; renderDialogView(stage); });
  stage.querySelector('#m1-ops-close')?.addEventListener('click', () => { opsOpen = false; renderDialogView(stage); });
  stage.querySelector('#m1-ops-gen')?.addEventListener('click', async () => {
    const prompt = stage.querySelector('#m1-ops-prompt').value.trim();
    if (!prompt) return;
    activePlan = await api.plan(prompt, s.path, s.selected);
    renderDialogView(stage);
  });
  stage.querySelectorAll('.m1-op-cb').forEach((cb) => {
    cb.addEventListener('change', () => { activePlan.operations[Number(cb.getAttribute('data-idx'))].selected = cb.checked; });
  });
  stage.querySelector('#m1-ops-exec')?.addEventListener('click', async () => {
    const res = await api.executePlan(activePlan.operations.filter((o) => o.selected));
    showToast(`Executed ${res.executed} operation(s)`, 'success');
    activePlan = null;
    store.set({ selected: [] });
  });
}
