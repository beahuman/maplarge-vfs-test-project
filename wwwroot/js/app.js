import { store } from './state.js';
import { api } from './api.js';
import { hydrateIcons, iconSvg } from './icons.js';
import { renderHost } from './host.js';
import { showToast } from './modals.js';
import { makeDraggable } from './drag.js';
import { renderDialogView } from './views/dialogView.js';
import { renderSpatialView } from './views/spatialView.js';
import { renderGalaxyView } from './views/galaxyView.js';
import { renderUltraView } from './views/ultraView.js';

const hostRoot = document.getElementById('host-root');
const triggerBtn = document.getElementById('rail-vfs-trigger');
const triggerIcon = document.getElementById('rail-vfs-icon');
const popover = document.getElementById('vfs-launch-popover');
const vfsLayer = document.getElementById('vfs-layer');
const vfsStage = document.getElementById('vfs-stage');
const dropzone = document.getElementById('vfs-dropzone');
const bottomBar = document.getElementById('vfs-bottom-bar');
let wasVfsOpen = false;
let lastModeKey = '';
let modeEnterTimer = null;

bottomBar.addEventListener('animationend', (e) => {
  if (e.animationName === 'vfsBarSlideIn') bottomBar.classList.remove('vfs-bar-enter');
  if (e.animationName === 'vfsBarSlideOut') bottomBar.classList.remove('vfs-bar-exit');
});

async function renderApp() {
  const s = store.state;
  document.documentElement.setAttribute('data-theme', s.theme);
  document.documentElement.setAttribute('data-shape', s.shape);

  renderHost(hostRoot);

  const showPopover = s.popoverOpen && !s.vfsOpen;
  triggerBtn.classList.toggle('open', showPopover || s.vfsOpen);
  triggerIcon.innerHTML = iconSvg(showPopover ? 'x' : 'database', 16);
  popover.classList.toggle('hidden', !showPopover);

  if (!s.vfsOpen) {
    wasVfsOpen = false;
    lastModeKey = '';
    vfsLayer.classList.add('hidden');
    return;
  }

  vfsLayer.classList.remove('hidden');
  const modeKey = `${s.mode}:${s.ultraSubMode}`;
  if (!wasVfsOpen) {
    wasVfsOpen = true;
    bottomBar.classList.remove('vfs-bar-exit');
    bottomBar.classList.add('vfs-bar-enter');
  }
  if (modeKey !== lastModeKey) {
    lastModeKey = modeKey;
    vfsStage.classList.add('vfs-mode-entering');
    clearTimeout(modeEnterTimer);
    modeEnterTimer = setTimeout(() => vfsStage.classList.remove('vfs-mode-entering'), 420);
  }

  document.getElementById('vfs-bar-path').textContent = s.path ? `/${s.path}/` : '/home/';
  const modeLabel = s.mode === 'dialog' ? 'table' : s.mode;
  const conciseLink = s.mode === 'ultra' && s.ultraSubMode === 'tactical'
    ? `?intent=${encodeURIComponent(s.intent)}`
    : `?view=${modeLabel}&path=/${s.path || ''}`;
  document.getElementById('vfs-deeplink-text').textContent = conciseLink;

  document.querySelectorAll('.vfs-bar-tab').forEach((t) => {
    t.classList.toggle('active', t.getAttribute('data-mode') === s.mode);
  });

  try {
    if (s.mode === 'dialog') await renderDialogView(vfsStage);
    else if (s.mode === 'spatial') await renderSpatialView(vfsStage);
    else if (s.mode === 'galaxy') await renderGalaxyView(vfsStage);
    else if (s.mode === 'ultra') await renderUltraView(vfsStage);
  } catch (err) {
    vfsStage.innerHTML = `
      <div style="background:#101315;border:1px solid #ef4444;border-radius:0.5rem;padding:1.5rem;color:#f5fcff;max-width:26.25rem;text-align:center;">
        <h3 style="margin:0 0 0.5rem;">Unable to load VFS view</h3>
        <p style="margin:0 0 0.75rem;color:#b8bec2;">${err.message}</p>
        <button class="hds-btn hds-btn-primary" id="vfs-retry" type="button">Retry</button>
      </div>
    `;
    vfsStage.querySelector('#vfs-retry')?.addEventListener('click', () => renderApp());
  }
}

hydrateIcons(document);
makeDraggable(document.getElementById('vfs-bottom-bar'), document.querySelector('#vfs-bottom-bar .vfs-bar-grip'));

triggerBtn.addEventListener('click', () => {
  if (store.state.vfsOpen) {
    store.set({ vfsOpen: false, popoverOpen: false });
  } else {
    store.set({ popoverOpen: !store.state.popoverOpen }, false);
  }
});

document.getElementById('launch-pop-close').addEventListener('click', () => store.set({ popoverOpen: false }, false));
document.querySelectorAll('[data-launch-mode]').forEach((b) => {
  b.addEventListener('click', () => {
    store.set({ vfsOpen: true, popoverOpen: false, mode: b.getAttribute('data-launch-mode'), ultraSubMode: 'chat' });
  });
});

document.getElementById('vfs-bar-path-wrap').addEventListener('click', () => {
  const p = store.state.path || '';
  if (!p) return;
  const idx = p.lastIndexOf('/');
  store.set({ path: idx < 0 ? '' : p.slice(0, idx), selected: [], q: '' });
});

document.querySelectorAll('.vfs-bar-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    store.set({ mode: tab.getAttribute('data-mode'), ultraSubMode: 'chat' });
  });
});

document.getElementById('vfs-bar-deeplink').addEventListener('click', () => {
  navigator.clipboard?.writeText(window.location.href);
  showToast('Copied deep-link URL to clipboard', 'success');
});

document.getElementById('vfs-bar-upload').addEventListener('change', async (e) => {
  if (!e.target.files?.length) return;
  const res = await api.upload(store.state.path, e.target.files);
  showToast(`Uploaded ${res.uploaded.length} file(s)`, 'success');
  renderApp();
});

document.getElementById('vfs-close-btn').addEventListener('click', () => {
  bottomBar.classList.remove('vfs-bar-enter');
  bottomBar.classList.add('vfs-bar-exit');
  setTimeout(() => {
    bottomBar.classList.remove('vfs-bar-exit');
    store.set({ vfsOpen: false, popoverOpen: false });
  }, 290);
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot.classList.contains('hidden')) {
      modalRoot.classList.add('hidden');
      modalRoot.innerHTML = '';
    } else if (store.state.popoverOpen) {
      store.set({ popoverOpen: false }, false);
    } else if (store.state.vfsOpen) {
      store.set({ vfsOpen: false });
    }
  }
});

let dragCounter = 0;
window.addEventListener('dragenter', (e) => {
  if (!store.state.vfsOpen || !e.dataTransfer?.types?.includes('Files')) return;
  dragCounter++;
  document.getElementById('dropzone-target-path').textContent = `Target: /${store.state.path || 'home'}`;
  dropzone.classList.remove('hidden');
});
window.addEventListener('dragleave', () => {
  dragCounter = Math.max(0, dragCounter - 1);
  if (dragCounter === 0) dropzone.classList.add('hidden');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropzone.classList.add('hidden');
  if (!store.state.vfsOpen || !e.dataTransfer?.files?.length) return;
  const res = await api.upload(store.state.path, e.dataTransfer.files);
  showToast(`Uploaded ${res.uploaded.length} file(s)`, 'success');
  renderApp();
});

store.subscribe(() => renderApp());
renderApp();
