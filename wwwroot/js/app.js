import { store } from './state.js';
import { api } from './api.js';
import { iconSvg, hydrateIcons } from './icons.js';
import { renderHost } from './host.js';
import { showOnboardingModal, showToast } from './modals.js';
import { renderDialogView } from './views/dialogView.js';
import { renderSpatialView } from './views/spatialView.js';
import { renderGalaxyView } from './views/galaxyView.js';
import { renderUltraView } from './views/ultraView.js';

const hostRoot = document.getElementById('host-root');
const vfsBackdrop = document.getElementById('vfs-backdrop');
const vfsShell = document.getElementById('vfs-shell');
const vfsStage = document.getElementById('vfs-stage');
const dropzone = document.getElementById('vfs-dropzone');

function openVfsWithOnboarding() {
  if (!store.state.onboarded) {
    showOnboardingModal((mode) => store.set({ vfsOpen: true, mode, onboarded: true }));
  } else {
    store.set({ vfsOpen: true });
  }
}

async function renderApp() {
  const s = store.state;
  document.documentElement.setAttribute('data-theme', s.theme);
  document.documentElement.setAttribute('data-shape', s.shape);

  renderHost(hostRoot, openVfsWithOnboarding);

  const badge = document.getElementById('vfs-host-badge');
  if (badge) badge.textContent = `Host: ${s.host === 'raptor' ? 'Raptor Geo' : 'Data Studio'}`;

  const themeBtnLabel = document.getElementById('theme-label');
  if (themeBtnLabel) themeBtnLabel.textContent = s.theme === 'dark' ? 'Light' : 'Dark';

  const shapeSelect = document.getElementById('shape-select');
  if (shapeSelect) shapeSelect.value = s.shape;

  document.querySelectorAll('.vfs-tab').forEach((tab) => {
    const active = tab.getAttribute('data-mode') === s.mode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });

  if (!s.vfsOpen) {
    vfsBackdrop.classList.add('hidden');
    return;
  }

  vfsBackdrop.classList.remove('hidden');

  try {
    if (s.mode === 'dialog') await renderDialogView(vfsStage);
    else if (s.mode === 'spatial') await renderSpatialView(vfsStage);
    else if (s.mode === 'galaxy') await renderGalaxyView(vfsStage);
    else if (s.mode === 'ultra') await renderUltraView(vfsStage);
  } catch (err) {
    vfsStage.innerHTML = `
      <div style="margin:auto;padding:32px;text-align:center;max-width:420px;">
        <h3 style="margin:0 0 8px;color:var(--status-danger-content);">Unable to load VFS view</h3>
        <p style="margin:0 0 14px;color:var(--content-secondary);">${err.message}</p>
        <button class="hds-btn hds-btn-primary" id="vfs-retry-btn" type="button">Retry</button>
      </div>
    `;
    vfsStage.querySelector('#vfs-retry-btn')?.addEventListener('click', () => renderApp());
  }
}

document.getElementById('vfs-brand-icon').innerHTML = iconSvg('layers', 18);
hydrateIcons(document);

document.querySelectorAll('.vfs-tab').forEach((tab) => {
  tab.addEventListener('click', () => store.set({ mode: tab.getAttribute('data-mode'), onboarded: true }));
});

document.getElementById('theme-toggle').addEventListener('click', () => {
  store.set({ theme: store.state.theme === 'dark' ? 'light' : 'dark' });
});

document.getElementById('shape-select').addEventListener('change', (e) => {
  store.set({ shape: e.target.value });
});

document.getElementById('vfs-close-btn').addEventListener('click', () => {
  store.set({ vfsOpen: false });
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot.classList.contains('hidden')) {
      modalRoot.classList.add('hidden');
      modalRoot.innerHTML = '';
    } else if (store.state.vfsOpen) {
      store.set({ vfsOpen: false });
    }
  }
});

// Full-shell drag-and-drop file upload
let dragCounter = 0;
vfsShell.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  dragCounter++;
  document.getElementById('dropzone-target-path').textContent = `Target: /${store.state.path}`;
  dropzone.classList.remove('hidden');
});
vfsShell.addEventListener('dragleave', () => {
  dragCounter = Math.max(0, dragCounter - 1);
  if (dragCounter === 0) dropzone.classList.add('hidden');
});
vfsShell.addEventListener('dragover', (e) => e.preventDefault());
vfsShell.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropzone.classList.add('hidden');
  if (!e.dataTransfer?.files?.length) return;
  try {
    const res = await api.upload(store.state.path, e.dataTransfer.files);
    showToast(`Uploaded ${res.uploaded.length} file(s)`, 'success');
    renderApp();
  } catch (err) {
    showToast(`Upload failed: ${err.message}`, 'error');
  }
});

store.subscribe(() => renderApp());
store.writeUrl();
renderApp();
