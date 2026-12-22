import { store } from './state.js';

export function attachToHost(file) {
  const layers = [...store.state.attachedLayers];
  if (!layers.some((l) => l.name === file.name || l.path === file.path)) {
    const palette = ['#0094d9', '#fff200', '#22c55e', '#866ae0', '#ef4444'];
    layers.unshift({
      id: `layer-${Date.now()}`,
      name: file.name,
      path: file.path,
      color: palette[layers.length % palette.length],
      visible: true,
      bbox: file.bbox || [-117.5, 33.6, -116.5, 34.0]
    });
    store.set({ attachedLayers: layers });
  }
}

export function renderHost(container) {
  const s = store.state;
  const isRaptor = s.host === 'raptor';

  if (!isRaptor) {
    container.innerHTML = `
      <div style="padding:1.5rem 4rem;height:100%;overflow:auto;background:#f1f5f9;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
          <h2 style="margin:0;">MapLarge Data Studio · Staged Datasets (${s.attachedLayers.length})</h2>
          <div class="host-switcher">
            <button class="host-switch-btn" data-host="raptor" type="button">Raptor Geo</button>
            <button class="host-switch-btn active" data-host="studio" type="button">Data Studio</button>
          </div>
        </div>
        <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:0.5rem;overflow:hidden;">
          <table style="width:100%;border-collapse:collapse;color:#0f172a;font-size:0.8125rem;">
            <thead><tr style="background:#f8fafc;border-bottom:1px solid #cbd5e1;"><th style="padding:0.625rem;text-align:left;">Dataset</th><th style="padding:0.625rem;text-align:left;">BBox</th><th style="padding:0.625rem;text-align:left;">Status</th><th style="padding:0.625rem;text-align:left;">Visible</th></tr></thead>
            <tbody>
              ${s.attachedLayers.map((l, idx) => `
                <tr style="border-bottom:1px solid #e2e8f0;">
                  <td style="padding:0.625rem;"><strong>${l.name}</strong></td>
                  <td class="mono" style="padding:0.625rem;">${l.bbox ? l.bbox.map((n) => n.toFixed(2)).join(', ') : 'Global'}</td>
                  <td style="padding:0.625rem;"><span class="hds-tag hds-tag-blue">Attached</span></td>
                  <td style="padding:0.625rem;"><input type="checkbox" data-host-layer="${idx}" ${l.visible ? 'checked' : ''} /></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    container.querySelectorAll('[data-host]').forEach((b) => b.addEventListener('click', () => store.set({ host: b.getAttribute('data-host') })));
    container.querySelectorAll('[data-host-layer]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const layers = [...store.state.attachedLayers];
        layers[Number(cb.getAttribute('data-host-layer'))].visible = cb.checked;
        store.set({ attachedLayers: layers });
      });
    });
    return;
  }

  let img = container.querySelector('.raptor-host-img');
  if (!img) {
    container.innerHTML = `<img class="raptor-host-img" src="/assets/raptor-host-ui.png" alt="MapLarge Raptor California Insurance Host" draggable="false" />`;
    img = container.querySelector('.raptor-host-img');
  }
  applyHostTransform();
}

export function applyHostTransform() {
  const img = document.querySelector('.raptor-host-img');
  if (!img) return;
  let { x, y, zoom } = store.state.mapCam || { x: 0, y: 0, zoom: 1 };
  if (zoom <= 1) {
    zoom = 1;
    x = 0;
    y = 0;
    store.state.mapCam = { x: 0, y: 0, zoom: 1 };
  }
  img.style.transformOrigin = 'center center';
  img.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
}

export function attachMapPanZoom(surfaceEl, isPanEnabledFn, onTransformChange) {
  if (!surfaceEl) return;
  let panning = false;
  let startX = 0;
  let startY = 0;
  let origX = 0;
  let origY = 0;

  surfaceEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !isPanEnabledFn()) return;
    if (e.target.closest('aside, button, input, select, a, .m2-active-bbox-banner, .m4-chat-modal, .m2-right-panel')) return;
    panning = true;
    startX = e.clientX;
    startY = e.clientY;
    origX = store.state.mapCam.x;
    origY = store.state.mapCam.y;
    surfaceEl.style.cursor = 'grabbing';
  });

  const onMove = (e) => {
    if (!panning) return;
    store.state.mapCam = {
      ...store.state.mapCam,
      x: Math.max(-600, Math.min(600, origX + (e.clientX - startX))),
      y: Math.max(-400, Math.min(400, origY + (e.clientY - startY)))
    };
    applyHostTransform();
    onTransformChange?.();
  };

  const onUp = () => {
    if (!panning) return;
    panning = false;
    surfaceEl.style.cursor = isPanEnabledFn() ? 'grab' : '';
  };

  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);

  surfaceEl.addEventListener('wheel', (e) => {
    if (e.target.closest('aside, .m4-chat-modal, .m2-right-panel')) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    const nextZoom = Math.max(1.0, Math.min(3.0, store.state.mapCam.zoom * factor));
    store.state.mapCam = nextZoom <= 1.0
      ? { x: 0, y: 0, zoom: 1.0 }
      : { ...store.state.mapCam, zoom: nextZoom };
    applyHostTransform();
    onTransformChange?.();
  }, { passive: false });
}
