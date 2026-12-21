import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast, showPreviewModal, showMoveCopyModal, showDeleteConfirmModal } from '../modals.js';

const CLUSTER_COLORS = {
  core: '#fff200',
  maritime: '#0094d9',
  aviation: '#22c55e',
  sar: '#f97316',
  geoparquet: '#fff200',
  raptor: '#0094d9',
  configs: '#b8bec2',
  missions: '#db2777',
  skills: '#fff200'
};

export async function renderGalaxyView(stage) {
  const graph = await api.graph();
  const nodes = graph.nodes || [];
  const edges = graph.edges || [];

  const clusters = [...new Set(nodes.map((n) => n.cluster))];
  let activeCluster = 'all';
  let showMinimap = false;
  let showPhysics = false;
  let spreadScale = 1.0;
  let selectedNode = nodes.find((n) => n.path === store.state.node) || nodes.find((n) => n.hubScore >= 90) || nodes[0];
  let hoveredNode = null;
  let cam = { x: 0, y: 0, zoom: 1 };

  const clusterAngles = {};
  clusters.forEach((c, idx) => { clusterAngles[c] = (idx / Math.max(1, clusters.length)) * Math.PI * 2; });

  const computePositions = () => nodes.map((n, idx) => {
    if (n.id === 'root') return { ...n, x: 0, y: 0 };
    const ang = clusterAngles[n.cluster] || 0;
    const baseR = (n.kind === 'folder' ? 110 : 195 + (idx % 5) * 32) * spreadScale;
    const jitter = ((idx * 37) % 100) / 100 - 0.5;
    return { ...n, x: Math.cos(ang + jitter * 0.55) * baseR, y: Math.sin(ang + jitter * 0.55) * baseR };
  });

  let simNodes = computePositions();
  let nodeById = new Map(simNodes.map((n) => [n.id, n]));

  stage.innerHTML = `
    <div class="m3-galaxy-modal">
      <canvas class="m3-canvas" id="m3-canvas"></canvas>

      <aside class="m3-left-panel" id="m3-left-panel"></aside>
      <aside class="m3-right-panel" id="m3-right-panel"></aside>

      <canvas class="m3-minimap ${showMinimap ? '' : 'hidden'}" id="m3-minimap"></canvas>

      <div class="m3-physics-pop ${showPhysics ? '' : 'hidden'}" id="m3-physics-pop">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;">
          <strong>Physics &amp; Cluster Filters</strong>
          <button class="hds-btn hds-btn-ghost hds-btn-icon hds-btn-sm" id="m3-phys-close" type="button">${iconSvg('x', 13)}</button>
        </div>
        <label style="font-size:11px;color:#b8bec2;">Node Spread (${spreadScale.toFixed(1)}x)</label>
        <input type="range" id="m3-spread" min="0.7" max="1.6" step="0.1" value="${spreadScale}" />
        <div style="display:flex;flex-wrap:wrap;gap:4px;">
          <button class="hds-btn hds-btn-sm ${activeCluster === 'all' ? 'hds-btn-primary' : 'hds-btn-outline'}" data-m3-cluster="all" type="button">All</button>
          ${clusters.map((c) => `<button class="hds-btn hds-btn-sm ${activeCluster === c ? 'hds-btn-primary' : 'hds-btn-outline'}" data-m3-cluster="${c}" type="button">${c}</button>`).join('')}
        </div>
      </div>

      <!-- Graph Controls Toolbar (Matches 06-4) -->
      <div class="m3-controls-bar" role="toolbar" aria-label="Graph Controls">
        <button class="hds-btn hds-btn-outline hds-btn-icon hds-btn-sm" id="m3-zoom-in" type="button" title="Zoom In">+</button>
        <button class="hds-btn hds-btn-outline hds-btn-sm" id="m3-fit" type="button">Fit</button>
        <button class="hds-btn hds-btn-outline hds-btn-icon hds-btn-sm" id="m3-zoom-out" type="button" title="Zoom Out">-</button>
        <button class="hds-btn hds-btn-outline hds-btn-sm" id="m3-minimap-btn" type="button">Minimap</button>
        <button class="hds-btn hds-btn-outline hds-btn-sm" id="m3-physics-btn" type="button">Physics &amp; Filters</button>
      </div>
    </div>
  `;

  const renderPanels = () => {
    const left = stage.querySelector('#m3-left-panel');
    const right = stage.querySelector('#m3-right-panel');
    if (!selectedNode) return;

    const conns = edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id);
    const neighbors = conns.map((e) => ({
      rel: e.relation,
      node: nodeById.get(e.source === selectedNode.id ? e.target : e.source)
    })).filter((x) => x.node);

    left.innerHTML = `
      <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#fff200;">RELATIONAL CONNECTIONS (${neighbors.length})</div>
      ${neighbors.slice(0, 6).map((c) => `
        <div class="m3-conn-card">
          <div style="font-size:10.5px;color:#7dc8ec;" class="mono">${formatBytes(c.node.sizeBytes)} · ${c.rel.toUpperCase()}</div>
          <strong style="font-size:12.5px;word-break:break-word;">${c.node.label}</strong>
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            ${(c.node.tags || []).slice(0, 3).map((t) => `<span class="hds-tag hds-tag-yellow">${t}</span>`).join('')}
          </div>
          <div style="display:flex;gap:6px;margin-top:2px;">
            <button class="hds-btn hds-btn-outline hds-btn-sm" data-m3-focus="${c.node.id}" style="flex:1;" type="button">Inspect Node</button>
            <button class="hds-btn hds-btn-outline hds-btn-sm" data-m3-preview="${c.node.path}" style="flex:1;" type="button">Trace Lineage</button>
          </div>
        </div>
      `).join('')}
    `;

    right.innerHTML = `
      <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#fff200;">SEMANTIC INSPECTOR</div>
      <strong style="font-size:14px;word-break:break-word;">${selectedNode.label}</strong>
      <div class="mono" style="font-size:11px;color:#939698;word-break:break-all;">
        Path: /${selectedNode.path}<br/>
        Size: ${formatBytes(selectedNode.sizeBytes)} · Hub ${selectedNode.hubScore}<br/>
        Cluster: ${selectedNode.cluster}
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;">
        ${selectedNode.kind === 'file' ? `
          <a class="hds-btn hds-btn-primary" href="${api.downloadUrl(selectedNode.path)}" download>${iconSvg('download', 14)} Download File</a>
          <button class="hds-btn hds-btn-outline" id="m3-mount" type="button">Mount in Raptor View</button>
          <button class="hds-btn hds-btn-outline" id="m3-move" type="button">Move / Copy to Folder</button>
          <button class="hds-btn hds-btn-outline" id="m3-deeplink" type="button">Copy Deep Link</button>
          <button class="hds-btn hds-btn-danger" id="m3-del" type="button">Delete File</button>
        ` : `<button class="hds-btn hds-btn-outline" id="m3-open-dir" type="button">Open Folder in Table</button>`}
      </div>
    `;

    left.querySelectorAll('[data-m3-focus]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedNode = nodeById.get(b.getAttribute('data-m3-focus'));
        store.set({ node: selectedNode.path });
        renderPanels();
        draw();
      });
    });
    left.querySelectorAll('[data-m3-preview]').forEach((b) => {
      b.addEventListener('click', () => showPreviewModal(b.getAttribute('data-m3-preview')));
    });

    right.querySelector('#m3-mount')?.addEventListener('click', () => {
      attachToHost({ name: selectedNode.label, path: selectedNode.path, bbox: selectedNode.bbox });
      showToast(`Mounted '${selectedNode.label}' in Raptor View`, 'success');
    });
    right.querySelector('#m3-move')?.addEventListener('click', async () => {
      const pick = await showMoveCopyModal('Move', 1);
      if (pick) { await api.move([selectedNode.path], pick.destinationFolder, pick.overwrite); showToast('Moved file', 'success'); renderGalaxyView(stage); }
    });
    right.querySelector('#m3-deeplink')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(window.location.href);
      showToast('Copied deep link URL', 'success');
    });
    right.querySelector('#m3-del')?.addEventListener('click', async () => {
      if (await showDeleteConfirmModal([{ path: selectedNode.path, sizeBytes: selectedNode.sizeBytes }])) {
        await api.remove([selectedNode.path]);
        showToast('File deleted', 'success');
        renderGalaxyView(stage);
      }
    });
    right.querySelector('#m3-open-dir')?.addEventListener('click', () => {
      store.set({ mode: 'dialog', path: selectedNode.path });
    });
  };

  const canvas = stage.querySelector('#m3-canvas');
  let dragging = false;
  let last = { x: 0, y: 0 };

  const draw = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const cx = rect.width / 2 + cam.x;
    const cy = rect.height / 2 + cam.y;

    const vis = (n) => activeCluster === 'all' || n.cluster === activeCluster || n.id === 'root';

    for (const e of edges) {
      const a = nodeById.get(e.source);
      const b = nodeById.get(e.target);
      if (!a || !b || !vis(a) || !vis(b)) continue;
      const lit = selectedNode && (e.source === selectedNode.id || e.target === selectedNode.id);
      ctx.strokeStyle = lit ? 'rgba(255, 242, 0, 0.72)' : 'rgba(184, 190, 194, 0.2)';
      ctx.lineWidth = lit ? 1.8 : 0.9;
      ctx.beginPath();
      ctx.moveTo(cx + a.x * cam.zoom, cy + a.y * cam.zoom);
      ctx.lineTo(cx + b.x * cam.zoom, cy + b.y * cam.zoom);
      ctx.stroke();
    }

    for (const n of simNodes) {
      if (!vis(n)) continue;
      const sx = cx + n.x * cam.zoom;
      const sy = cy + n.y * cam.zoom;
      const r = n.id === 'root' ? 12 : n.kind === 'folder' ? 7 : 5 + (n.hubScore / 100) * 6;
      const isSel = selectedNode?.id === n.id;
      const isHov = hoveredNode?.id === n.id;

      ctx.fillStyle = isSel ? '#fff200' : (CLUSTER_COLORS[n.cluster] || '#0094d9');
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();

      if (isSel || isHov) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Labels on top hub nodes (>= 84) + hovered/selected only
      if (n.hubScore >= 84 || isSel || isHov) {
        ctx.font = '11px "Aktiv Grotesk", sans-serif';
        const w = ctx.measureText(n.label).width + 12;
        ctx.fillStyle = 'rgba(16, 19, 21, 0.9)';
        ctx.fillRect(sx - w / 2, sy + r + 5, w, 19);
        ctx.strokeStyle = isSel ? '#fff200' : '#4f5152';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx - w / 2, sy + r + 5, w, 19);
        ctx.fillStyle = '#f5fcff';
        ctx.textAlign = 'center';
        ctx.fillText(n.label, sx, sy + r + 18);
      }
    }

    if (showMinimap) {
      const mm = stage.querySelector('#m3-minimap');
      const mctx = mm.getContext('2d');
      mm.width = 140; mm.height = 96;
      mctx.clearRect(0, 0, 140, 96);
      for (const n of simNodes) {
        mctx.fillStyle = n.id === selectedNode?.id ? '#fff200' : '#0094d9';
        mctx.fillRect(70 + n.x * 0.18, 48 + n.y * 0.12, 2.5, 2.5);
      }
    }
  };

  canvas.addEventListener('mousedown', (e) => { dragging = true; last = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('mouseup', () => { dragging = false; });
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    if (dragging) { cam.x += e.clientX - last.x; cam.y += e.clientY - last.y; last = { x: e.clientX, y: e.clientY }; draw(); return; }
    const mx = (e.clientX - rect.left - rect.width / 2 - cam.x) / cam.zoom;
    const my = (e.clientY - rect.top - rect.height / 2 - cam.y) / cam.zoom;
    hoveredNode = simNodes.find((n) => Math.hypot(n.x - mx, n.y - my) < 14) || null;
    draw();
  });
  canvas.addEventListener('click', () => {
    if (hoveredNode) {
      selectedNode = hoveredNode;
      store.set({ node: selectedNode.path });
      renderPanels();
      draw();
    }
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.zoom = Math.max(0.4, Math.min(3, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); draw(); }, { passive: false });

  stage.querySelector('#m3-zoom-in').addEventListener('click', () => { cam.zoom = Math.min(3, cam.zoom * 1.2); draw(); });
  stage.querySelector('#m3-zoom-out').addEventListener('click', () => { cam.zoom = Math.max(0.4, cam.zoom * 0.85); draw(); });
  stage.querySelector('#m3-fit').addEventListener('click', () => { cam = { x: 0, y: 0, zoom: 1 }; draw(); });
  stage.querySelector('#m3-minimap-btn').addEventListener('click', () => {
    showMinimap = !showMinimap;
    stage.querySelector('#m3-minimap').classList.toggle('hidden', !showMinimap);
    draw();
  });
  stage.querySelector('#m3-physics-btn').addEventListener('click', () => {
    showPhysics = !showPhysics;
    stage.querySelector('#m3-physics-pop').classList.toggle('hidden', !showPhysics);
  });
  stage.querySelector('#m3-phys-close').addEventListener('click', () => {
    showPhysics = false;
    stage.querySelector('#m3-physics-pop').classList.add('hidden');
  });
  stage.querySelector('#m3-spread').addEventListener('input', (e) => {
    spreadScale = Number(e.target.value);
    simNodes = computePositions();
    nodeById = new Map(simNodes.map((n) => [n.id, n]));
    draw();
  });
  stage.querySelectorAll('[data-m3-cluster]').forEach((b) => {
    b.addEventListener('click', () => {
      activeCluster = b.getAttribute('data-m3-cluster');
      stage.querySelectorAll('[data-m3-cluster]').forEach((x) => {
        x.className = `hds-btn hds-btn-sm ${x.getAttribute('data-m3-cluster') === activeCluster ? 'hds-btn-primary' : 'hds-btn-outline'}`;
      });
      draw();
    });
  });

  renderPanels();
  requestAnimationFrame(draw);
}
