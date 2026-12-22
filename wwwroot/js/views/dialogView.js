import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { makeDraggable } from '../drag.js';
import { showToast, showAttachConfirmationToast, showPromptModal, showDeleteConfirmModal, showMoveCopyModal, showPreviewModal } from '../modals.js';

let opsStep = 0; // 0 = table, 1 = enter prompt, 2 = review diff plan, 3 = audit done
let activePlan = null;
let lastPrompt = '';
let lastExecutedCount = 0;

const FAVORITES = [
  { label: 'California Insurance', path: 'datasets/california-insurance' },
  { label: 'Flat File Feeds (F3)', path: 'datasets/ais-maritime' },
  { label: 'Radar & GeoTIFF', path: 'datasets/sar-imagery' },
  { label: 'MLflow Checkpoints', path: 'datasets/geoparquet' }
];

const BUCKETS = [
  { label: '/home/', path: '' },
  { label: '/prod/raptor/', path: 'raptor-layers' },
  { label: '/prod/notebooks/', path: 'missions' },
  { label: '/prod/flat-file-feeds/', path: 'configs' },
  { label: '/prod/radar_tiles/', path: 'radar_tiles' },
  { label: '/archive/2025/', path: 'archive' }
];

function formatLabel(it) {
  if (it.kind === 'folder') return 'DIR';
  const ext = (it.extension || '').toLowerCase();
  const map = {
    parquet: 'GeoParquet',
    csv: 'F3 CSV',
    geojson: 'GeoJSON',
    ipynb: 'Notebook',
    json: 'Schema',
    tif: 'GeoTIFF',
    pmtiles: 'PMTiles',
    md: 'SKILL.md',
    txt: 'Text'
  };
  return map[ext] || ext.toUpperCase() || 'FILE';
}

function formatDateIso(d) {
  try {
    return new Date(d).toISOString().slice(0, 10);
  } catch {
    return '2026-12-18';
  }
}

export async function renderDialogView(stage) {
  const s = store.state;
  const listing = s.q || s.ext ? await api.search(s.path, s.q, s.ext) : await api.browse(s.path);

  const items = [
    ...listing.folders.map((f) => ({ ...f, kind: 'folder', extension: 'DIR', sizeBytes: 0 })),
    ...listing.files.map((f) => ({ ...f, kind: 'file' }))
  ];
  const selSet = new Set(s.selected);
  const selectedItems = items.filter((it) => selSet.has(it.path));

  const sidebarHtml = `
    <aside class="m1-sidebar">
      <div class="m1-sec-lbl">FAVORITES</div>
      ${FAVORITES.map((f) => `
        <button class="m1-nav-btn ${s.path === f.path ? 'active' : ''}" data-m1-path="${f.path}" type="button">
          <span class="m1-nav-ic">${iconSvg('star', 14)}</span>
          <span>${f.label}</span>
        </button>
      `).join('')}

      <div class="m1-sec-lbl" style="margin-top:0.5rem;">MOUNTED BUCKETS</div>
      ${BUCKETS.map((b) => `
        <button class="m1-nav-btn bucket ${s.path === b.path ? 'active' : ''}" data-m1-path="${b.path}" type="button">
          <span class="m1-nav-ic">${iconSvg('folder', 14)}</span>
          <span>${b.label}</span>
        </button>
      `).join('')}
    </aside>
  `;

  const pathParts = (s.path || '').split('/').filter(Boolean);
  const parentPath = pathParts.length > 0 ? pathParts.slice(0, -1).join('/') : null;
  const headerHtml = `
    <header class="m1-header" id="m1-drag-handle">
      <div style="display:flex;align-items:center;gap:0.5rem;min-width:0;">
        <span style="color:#b8bec2;display:inline-flex;flex-shrink:0;">${iconSvg('dotsVertical', 16)}</span>
        <strong class="mono" style="font-size:0.75rem;color:#fff200;white-space:nowrap;">VIRTUAL FILE SYSTEM · TABLE / DIALOG</strong>
      </div>
      <div class="m1-breadcrumbs">
        <button class="m1-crumb-btn ${pathParts.length === 0 ? 'active' : ''}" data-m1-path="" type="button">/home</button>
        ${pathParts.map((seg, i) => {
          const p = pathParts.slice(0, i + 1).join('/');
          return `<span style="color:#696c6e;">/</span><button class="m1-crumb-btn ${i === pathParts.length - 1 ? 'active' : ''}" data-m1-path="${p}" type="button">${seg}</button>`;
        }).join('')}
      </div>
    </header>
  `;

  if (opsStep > 0) {
    const approvedCount = activePlan ? activePlan.operations.filter((o) => o.selected).length : 0;
    const totalOps = activePlan ? activePlan.operations.length : 0;

    stage.innerHTML = `
      <div class="m1-modal" id="m1-modal">
        ${headerHtml}
        <div class="m1-body">
          ${sidebarHtml}
          <section class="m1-ops-pane">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:0.625rem;">
              <div class="m1-stepper">
                <span class="m1-step-pill ${opsStep === 1 ? 'active' : 'done'}">1. Enter Prompt</span>
                <span class="m1-step-pill ${opsStep === 2 ? 'active' : opsStep === 3 ? 'done' : ''}">2. Review &amp; Edit Diff Plan</span>
                <span class="m1-step-pill ${opsStep === 3 ? 'done' : ''}">3. Execute &amp; Audit</span>
              </div>
              <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" id="m1-ops-close" type="button" aria-label="Exit Bulk Ops">${iconSvg('x', 14)}</button>
            </div>

            ${opsStep === 1 ? `
              <div style="display:flex;flex-direction:column;gap:0.625rem;">
                <label style="font-size:0.75rem;color:#b8bec2;">Describe the batch file operation across <span class="mono" style="color:#fff200;">/${s.path || 'home'}/</span></label>
                <textarea class="hds-input" id="m1-ops-prompt" rows="3" style="height:auto;padding:0.625rem 0.75rem;" placeholder="e.g. Move all 2025 CSVs and temporary notebooks into /archive/2025/">${lastPrompt.replace(/</g, '&lt;')}</textarea>
                <div style="display:flex;gap:0.375rem;flex-wrap:wrap;">
                  <button class="hds-btn hds-btn-outline hds-btn-sm" data-ops-preset="Move all 2025 CSVs and temporary notebooks into /archive/2025/" type="button">Archive CSVs &amp; Notebooks</button>
                  <button class="hds-btn hds-btn-outline hds-btn-sm" data-ops-preset="Copy all geojson files to uploads" type="button">Copy GeoJSON to /uploads</button>
                  <button class="hds-btn hds-btn-outline hds-btn-sm" data-ops-preset="Stage california wildfire files to Raptor" type="button">Stage CA Wildfire Layers</button>
                </div>
              </div>
            ` : opsStep === 2 ? `
              <div class="m1-ops-prompt-bar">
                <div style="min-width:0;font-size:0.75rem;color:#f5fcff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                  <span class="mono" style="color:#fff200;">Prompt:</span> "${activePlan?.prompt || lastPrompt}"
                </div>
                <div style="display:flex;gap:0.5rem;flex-shrink:0;">
                  <button class="hds-btn hds-btn-cyan-outline hds-btn-sm" id="m1-ops-modify" type="button">Modify Prompt</button>
                  <button class="hds-btn hds-btn-danger-outline hds-btn-sm" id="m1-ops-cancel" type="button">Cancel Plan</button>
                </div>
              </div>

              <div class="m1-row-list">
                ${totalOps === 0 ? `
                  <div style="padding:1.75rem;text-align:center;color:#939698;border:1px dashed #4f5152;border-radius:0.375rem;">
                    No matching files found for that prompt. Click <strong>Modify Prompt</strong> to refine.
                  </div>
                ` : activePlan.operations.map((o, i) => `
                  <div class="m1-ops-diff-row">
                    <div style="display:flex;align-items:center;gap:0.625rem;min-width:0;flex:1;">
                      <button class="m1-cb-btn ${o.selected ? 'checked' : ''}" data-op-idx="${i}" type="button" aria-label="Toggle operation">
                        ${o.selected ? iconSvg('check', 13) : ''}
                      </button>
                      <span style="color:#7dc8ec;display:inline-flex;">${iconSvg('file', 14)}</span>
                      <span class="mono" style="font-size:0.75rem;color:#f5fcff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${o.sourcePath}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:0.5rem;flex-shrink:0;">
                      ${o.selected ? `
                        <span class="hds-tag hds-tag-green mono">${o.action.toUpperCase()} → ${o.targetPath || 'confirm'}</span>
                      ` : `
                        <span class="hds-tag mono">Excluded: Keep in /${s.path || ''}</span>
                      `}
                      <button class="hds-btn hds-btn-ghost hds-btn-icon-sm" data-op-idx="${i}" type="button" title="Toggle exclude" style="color:${o.selected ? '#fca5a5' : '#b8bec2'};">
                        ${iconSvg('trash', 13)}
                      </button>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : `
              <div style="padding:1.5rem;background:#181a1b;border:1px solid #22c55e;border-radius:0.5rem;display:flex;flex-direction:column;gap:0.625rem;">
                <strong style="color:#86efac;font-size:0.875rem;">Execution &amp; Audit Complete</strong>
                <p style="margin:0;color:#b8bec2;font-size:0.7813rem;">Successfully executed ${lastExecutedCount} deterministic VFS operation(s). Audit log recorded.</p>
                <div>
                  <button class="hds-btn hds-btn-primary" id="m1-ops-done" type="button">Return to File Browser</button>
                </div>
              </div>
            `}
          </section>
        </div>

        <footer class="m1-footer">
          <span class="mono" style="font-size:0.75rem;color:#b8bec2;">
            ${opsStep === 1 ? 'Enter natural-language rule or pick a preset above' : opsStep === 2 ? `${approvedCount} of ${totalOps} operations approved` : `Executed ${lastExecutedCount} operation(s)`}
          </span>
          <div style="display:flex;gap:0.5rem;">
            ${opsStep === 1 ? `
              <button class="hds-btn hds-btn-outline" id="m1-ops-cancel" type="button" style="height:2.25rem;">Cancel</button>
              <button class="hds-btn hds-btn-primary" id="m1-ops-gen" type="button" style="height:2.25rem;">${iconSvg('sparkle', 16)} Generate Diff Plan</button>
            ` : opsStep === 2 ? `
              <button class="hds-btn hds-btn-outline" id="m1-ops-cancel-foot" type="button" style="height:2.25rem;">Cancel</button>
              <button class="hds-btn hds-btn-primary" id="m1-ops-exec" ${approvedCount === 0 ? 'disabled' : ''} type="button" style="height:2.25rem;">${iconSvg('play', 16)} Execute ${approvedCount} Approved Ops</button>
            ` : `
              <button class="hds-btn hds-btn-primary" id="m1-ops-done" type="button" style="height:2.25rem;">Done</button>
            `}
          </div>
        </footer>
      </div>
    `;

    makeDraggable(stage.querySelector('#m1-modal'), stage.querySelector('#m1-drag-handle'));

    stage.querySelectorAll('[data-m1-path]').forEach((b) => {
      b.addEventListener('click', () => {
        opsStep = 0;
        store.set({ path: b.getAttribute('data-m1-path'), selected: [], q: '' });
      });
    });
    const exitOps = () => { opsStep = 0; activePlan = null; renderDialogView(stage); };
    stage.querySelector('#m1-ops-close')?.addEventListener('click', exitOps);
    stage.querySelector('#m1-ops-cancel')?.addEventListener('click', exitOps);
    stage.querySelector('#m1-ops-cancel-foot')?.addEventListener('click', exitOps);
    stage.querySelector('#m1-ops-modify')?.addEventListener('click', () => { opsStep = 1; renderDialogView(stage); });
    stage.querySelector('#m1-ops-done')?.addEventListener('click', exitOps);

    stage.querySelectorAll('[data-ops-preset]').forEach((b) => {
      b.addEventListener('click', () => {
        const inp = stage.querySelector('#m1-ops-prompt');
        if (inp) inp.value = b.getAttribute('data-ops-preset');
      });
    });

    stage.querySelector('#m1-ops-gen')?.addEventListener('click', async () => {
      const prompt = stage.querySelector('#m1-ops-prompt').value.trim();
      if (!prompt) return;
      lastPrompt = prompt;
      activePlan = await api.plan(prompt, s.path, s.selected);
      opsStep = 2;
      renderDialogView(stage);
    });

    stage.querySelectorAll('[data-op-idx]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.getAttribute('data-op-idx'));
        activePlan.operations[idx].selected = !activePlan.operations[idx].selected;
        renderDialogView(stage);
      });
    });

    stage.querySelector('#m1-ops-exec')?.addEventListener('click', async () => {
      const selectedOps = activePlan.operations.filter((o) => o.selected);
      const res = await api.executePlan(selectedOps);
      for (const op of selectedOps.filter((o) => o.action === 'attach')) {
        attachToHost({ name: op.sourcePath.split('/').pop(), path: op.sourcePath });
      }
      lastExecutedCount = res.executed;
      opsStep = 3;
      showToast(`Executed ${res.executed} operation(s)`, 'success');
      renderDialogView(stage);
    });
    return;
  }

  stage.innerHTML = `
    <div class="m1-modal" id="m1-modal">
      ${headerHtml}
      <div class="m1-body">
        ${sidebarHtml}

        <section class="m1-main">
          <div class="m1-topbar">
            <div class="m1-search-wrap">
              <span style="position:absolute;left:0.6875rem;color:#b8bec2;pointer-events:none;display:inline-flex;">${iconSvg('search', 15)}</span>
              <input class="m1-search-input" id="m1-search" placeholder="Search files, schemas, notebooks..." value="${s.q.replace(/"/g, '&quot;')}" />
            </div>
            <label class="hds-btn hds-btn-cyan-outline hds-btn-lg" style="cursor:pointer;">
              ${iconSvg('upload', 16)} Upload
              <input type="file" id="m1-upload" multiple hidden />
            </label>
            <button class="hds-btn hds-btn-cyan-outline hds-btn-lg" id="m1-mkdir" type="button">${iconSvg('folderPlus', 16)} New Folder</button>
            <button class="hds-btn hds-btn-yellow-outline hds-btn-lg" id="m1-ops-btn" type="button">${iconSvg('layers', 16)} AI Bulk Ops</button>
          </div>

          ${selectedItems.length ? `
            <div class="m1-sel-bar">
              <span><strong>${selectedItems.length}</strong> selected (${formatBytes(selectedItems.reduce((a, b) => a + b.sizeBytes, 0))})</span>
              <div style="display:flex;gap:0.375rem;">
                <button class="hds-btn hds-btn-primary hds-btn-sm" id="m1-attach" type="button">Attach to Raptor View</button>
                <button class="hds-btn hds-btn-outline hds-btn-sm" id="m1-move" type="button">Move</button>
                <button class="hds-btn hds-btn-outline hds-btn-sm" id="m1-copy" type="button">Copy</button>
                ${selectedItems.length === 1 ? `<button class="hds-btn hds-btn-outline hds-btn-sm" id="m1-rename" type="button">Rename</button>` : ''}
                <button class="hds-btn hds-btn-danger hds-btn-sm" id="m1-delete" type="button">Delete</button>
              </div>
            </div>
          ` : ''}

          <div class="m1-row-list">
            ${parentPath !== null ? `
              <div class="m1-row" data-m1-path="${parentPath}" style="cursor:pointer;">
                <span style="width:1.25rem;display:inline-flex;justify-content:center;color:#7dc8ec;">${iconSvg('folder', 15)}</span>
                <div class="m1-row-name"><span>.. (Up one level)</span></div>
                <span class="m1-row-fmt">DIR</span>
                <span class="m1-row-size">—</span>
                <span class="m1-row-date">—</span>
                <span class="m1-row-actions"></span>
              </div>
            ` : ''}
            ${items.length === 0 ? `
              <div style="text-align:center;padding:2.625rem;color:#939698;border:1px dashed #2a2e32;border-radius:0.375rem;">Empty directory or no search matches.</div>
            ` : items.map((it) => `
              <div class="m1-row ${selSet.has(it.path) ? 'selected' : ''}">
                <button class="m1-cb-btn ${selSet.has(it.path) ? 'checked' : ''}" data-path="${it.path}" type="button" aria-label="Select ${it.name}">
                  ${selSet.has(it.path) ? iconSvg('check', 13) : ''}
                </button>
                <div class="m1-row-name" data-open="${it.path}" data-kind="${it.kind}">
                  <span style="color:${it.kind === 'folder' ? '#fff200' : '#7dc8ec'};display:inline-flex;flex-shrink:0;">${iconSvg(it.kind === 'folder' ? 'folder' : 'file', 16)}</span>
                  <span>${it.name}</span>
                </div>
                <span class="m1-row-fmt">${formatLabel(it)}</span>
                <span class="m1-row-size">${it.kind === 'folder' ? `${it.itemCount} items` : formatBytes(it.sizeBytes)}</span>
                <span class="m1-row-date">${formatDateIso(it.modifiedUtc)}</span>
                <div class="m1-row-actions">
                  ${it.kind === 'file' ? `
                    <a class="hds-btn hds-btn-ghost hds-btn-icon-sm" href="${api.downloadUrl(it.path)}" download title="Download">${iconSvg('download', 14)}</a>
                  ` : `
                    <button class="hds-btn hds-btn-ghost hds-btn-icon-sm" data-open="${it.path}" data-kind="folder" title="Open folder" type="button">${iconSvg('folder', 14)}</button>
                  `}
                  <button class="hds-btn hds-btn-ghost hds-btn-icon-sm" data-m1-copy-one="${it.path}" title="Copy to..." type="button">${iconSvg('copy', 14)}</button>
                  <button class="hds-btn hds-btn-ghost hds-btn-icon-sm" data-m1-del-one="${it.path}" title="Delete" type="button" style="color:#fca5a5;">${iconSvg('trash', 14)}</button>
                </div>
              </div>
            `).join('')}
          </div>

          <div class="m1-ai-staging-card">
            <div style="min-width:0;display:flex;flex-direction:column;gap:0.125rem;">
              <strong class="mono" style="font-size:0.75rem;color:#fff200;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                AI FILE-TO-ACTION STAGING · Detected GeoParquet (EPSG:4326 · 915k Parcels)
              </strong>
              <span style="font-size:0.75rem;color:#b8bec2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                Suggested: Preview on Raptor Map Layer, Mount in GPU Notebook, or Create DataStream
              </span>
            </div>
            <button class="hds-btn hds-btn-yellow-outline" id="m1-stage-plan" type="button" style="flex-shrink:0;">
              ${iconSvg('sparkle', 16)} Stage AI Plan
            </button>
          </div>
        </section>
      </div>

      <footer class="m1-footer">
        <span class="mono" style="font-size:0.75rem;color:#b8bec2;">
          ${listing.folders.length} folders · ${listing.files.length} files · ${formatBytes(listing.totalSizeBytes || 0)} · ${selectedItems.length} staged
        </span>
        <div style="display:flex;align-items:center;gap:0.5rem;">
          <button class="hds-btn hds-btn-outline" id="m1-foot-cancel" type="button" style="height:2.25rem;">Cancel</button>
          <button class="hds-btn hds-btn-primary" id="m1-foot-attach" type="button" style="height:2.25rem;">
            ${iconSvg('link', 16)} Attach Selected (${selectedItems.length || Math.min(3, listing.files.length)}) to Raptor View
          </button>
        </div>
      </footer>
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

  stage.querySelectorAll('.m1-cb-btn').forEach((cb) => {
    cb.addEventListener('click', () => {
      const p = cb.getAttribute('data-path');
      const next = new Set(store.state.selected);
      if (next.has(p)) next.delete(p); else next.add(p);
      store.set({ selected: [...next] });
    });
  });

  stage.querySelectorAll('[data-open]').forEach((el) => {
    el.addEventListener('click', () => {
      const p = el.getAttribute('data-open');
      if (el.getAttribute('data-kind') === 'folder') store.set({ path: p, selected: [], q: '' });
      else showPreviewModal(p);
    });
  });

  stage.querySelectorAll('[data-m1-copy-one]').forEach((b) => {
    b.addEventListener('click', async () => {
      const p = b.getAttribute('data-m1-copy-one');
      const pick = await showMoveCopyModal('Copy', 1);
      if (pick) {
        await api.copy([p], pick.destinationFolder, pick.overwrite);
        showToast(`Copied to /${pick.destinationFolder || 'home'}`, 'success');
        renderDialogView(stage);
      }
    });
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

  const attachAndToast = (pick) => {
    const prevLayers = [...store.state.attachedLayers];
    pick.forEach((f) => attachToHost(f));
    showAttachConfirmationToast(pick, () => {
      store.set({ attachedLayers: prevLayers });
      showToast('Reverted Raptor layer attachment', 'info');
    });
  };

  stage.querySelector('#m1-attach')?.addEventListener('click', () => {
    const files = selectedItems.filter((i) => i.kind === 'file');
    attachAndToast(files.length ? files : listing.files.slice(0, 3));
  });
  stage.querySelector('#m1-foot-attach')?.addEventListener('click', () => {
    const files = selectedItems.filter((i) => i.kind === 'file');
    attachAndToast(files.length ? files : listing.files.slice(0, 3));
  });
  stage.querySelector('#m1-foot-cancel')?.addEventListener('click', () => store.set({ vfsOpen: false, popoverOpen: false }));
  stage.querySelector('#m1-stage-plan')?.addEventListener('click', () => {
    opsStep = 1;
    renderDialogView(stage);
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

  makeDraggable(stage.querySelector('#m1-modal'), stage.querySelector('#m1-drag-handle'));

  stage.querySelector('#m1-ops-btn').addEventListener('click', () => {
    opsStep = 1;
    renderDialogView(stage);
  });
}
