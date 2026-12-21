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
      <div style="padding:24px 64px;height:100%;overflow:auto;background:#f1f5f9;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
          <h2 style="margin:0;">MapLarge Data Studio · Staged Datasets (${s.attachedLayers.length})</h2>
          <div class="host-switcher">
            <button class="host-switch-btn" data-host="raptor" type="button">Raptor Geo</button>
            <button class="host-switch-btn active" data-host="studio" type="button">Data Studio</button>
          </div>
        </div>
        <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
          <table class="m1-table" style="color:#0f172a;">
            <thead><tr style="background:#f8fafc;"><th style="padding:10px;text-align:left;">Dataset</th><th style="padding:10px;text-align:left;">BBox</th><th style="padding:10px;text-align:left;">Status</th><th style="padding:10px;text-align:left;">Visible</th></tr></thead>
            <tbody>
              ${s.attachedLayers.map((l, idx) => `
                <tr>
                  <td><strong>${l.name}</strong></td>
                  <td class="mono">${l.bbox ? l.bbox.map((n) => n.toFixed(2)).join(', ') : 'Global'}</td>
                  <td><span class="hds-tag hds-tag-blue">Attached</span></td>
                  <td><input type="checkbox" data-host-layer="${idx}" ${l.visible ? 'checked' : ''} /></td>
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

  container.innerHTML = `
    <img class="raptor-host-img" src="/assets/raptor-host-ui.png" alt="MapLarge Raptor California Insurance Host" />
    <div class="host-top-controls">
      <div class="host-switcher" role="group" aria-label="Mock Host Switcher">
        <button class="host-switch-btn active" data-host="raptor" type="button">Raptor Geo</button>
        <button class="host-switch-btn" data-host="studio" type="button">Data Studio</button>
      </div>
      <span class="hds-tag hds-tag-blue" style="background:#0b0f12;color:#7dc8ec;">${s.attachedLayers.filter((l) => l.visible).length} Attached</span>
    </div>
  `;

  container.querySelectorAll('[data-host]').forEach((b) => {
    b.addEventListener('click', () => store.set({ host: b.getAttribute('data-host') }));
  });
}
