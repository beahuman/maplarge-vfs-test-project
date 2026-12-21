import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast, showPreviewModal, showMoveCopyModal, showDeleteConfirmModal } from '../modals.js';

const CLUSTER_ANCHORS = {
  core: { x: 0, y: -15, color: '#fff200' },
  geoparquet: { x: -135, y: -120, color: '#fff200' },
  raptor: { x: 145, y: -115, color: '#0094d9' },
  skills: { x: -145, y: 115, color: '#fff200' },
  maritime: { x: 145, y: 110, color: '#0094d9' },
  configs: { x: 175, y: -5, color: '#b8bec2' },
  sar: { x: -180, y: -10, color: '#f97316' },
  aviation: { x: 15, y: 165, color: '#22c55e' },
  missions: { x: -10, y: -175, color: '#db2777' }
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
  let tracedNodeId = null;
  let hoveredNode = null;
  let cam = { x: 0, y: 0, zoom: 1 };

  const computePositions = () => {
    const counts = {};
    return nodes.map((n) => {
      if (n.id === 'root') return { ...n, x: 0, y: -18 };
      const anchor = CLUSTER_ANCHORS[n.cluster] || { x: 0, y: 0, color: '#0094d9' };
      const idx = counts[n.cluster] || 0;
      counts[n.cluster] = idx + 1;
      const isMajorHub = n.hubScore >= 88;
      const ang = (idx * 2.39996) + (anchor.x * 0.01);
      const r = isMajorHub ? 54 * spreadScale : (n.kind === 'folder' ? 70 : 88 + (idx % 3) * 26) * spreadScale;
      return {
        ...n,
        x: anchor.x * spreadScale + Math.cos(ang) * r,
        y: anchor.y * spreadScale + Math.sin(ang) * r
      };
    });
  };

  let simNodes = computePositions();
  let nodeById = new Map(simNodes.map((n) => [n.id, n]));

  stage.innerHTML = `
    <div class="m3-galaxy-modal">
      <canvas class="m3-canvas" id="m3-canvas"></canvas>

      <aside class="m3-left-panel" id="m3-left-panel"></aside>
      <aside class="m3-right-panel" id="m3-right-panel"></aside>

      <canvas class="m3-minimap ${showMinimap ? '' : 'hidden'}" id="m3-minimap"></canvas>

      <div class="m3-physics-pop ${showPhysics ? '' : 'hidden'}" id="m3-physics-pop">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.75rem;">
          <strong class="mono" style="color:#fff200;">PHYSICS &amp; CLUSTER FILTERS</strong>
          <button class="hds-btn hds-btn-ghost hds-btn-icon-sm" id="m3-phys-close" type="button">${iconSvg('x', 13)}</button>
        </div>
        <label style="font-size:0.6875rem;color:#b8bec2;">Node Spread (${spreadScale.toFixed(1)}x)</label>
        <input type="range" id="m3-spread" min="0.7" max="1.6" step="0.1" value="${spreadScale}" style="accent-color:#0094d9;" />
        <div style="display:flex;flex-wrap:wrap;gap:0.25rem;">
          <button class="hds-btn hds-btn-sm ${activeCluster === 'all' ? 'hds-btn-primary' : 'hds-btn-outline'}" data-m3-cluster="all" type="button">All</button>
          ${clusters.map((c) => `<button class="hds-btn hds-btn-sm ${activeCluster === c ? 'hds-btn-primary' : 'hds-btn-outline'}" data-m3-cluster="${c}" type="button">${c}</button>`).join('')}
        </div>
      </div>

      <!-- Bottom-Center GalaxyControlsToolbar (190:623) -->
      <div class="m3-controls-bar" role="toolbar" aria-label="Graph Controls">
        <button class="m3-ctrl-btn" id="m3-zoom-in" type="button" title="Zoom In">+</button>
        <button class="m3-ctrl-btn" id="m3-fit" type="button">Fit</button>
        <button class="m3-ctrl-btn" id="m3-zoom-out" type="button" title="Zoom Out">-</button>
        <button class="m3-ctrl-btn" id="m3-minimap-btn" type="button">Minimap</button>
        <button class="m3-ctrl-btn" id="m3-physics-btn" type="button">${iconSvg('sliders', 14)} Physics &amp; Filters</button>
      </div>
    </div>
  `;

  const renderPanels = () => {
    const left = stage.querySelector('#m3-left-panel');
    const right = stage.querySelector('#m3-right-panel');
    if (!selectedNode) return;

    const conns = edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id);
    const neighbors = conns.map((e) => ({
      rel: e.relation === 'references' ? 'SHARED LINEAGE' : 'PARENT FOLDER',
      node: nodeById.get(e.source === selectedNode.id ? e.target : e.source)
    })).filter((x) => x.node);

    left.innerHTML = `
      <div class="mono" style="font-size:0.75rem;color:#fff200;">RELATIONAL CONNECTIONS (${neighbors.length})</div>
      ${neighbors.slice(0, 6).map((c) => {
        const folderPart = (c.node.path || 'home').split('/')[0] || 'home';
        const stem = c.node.label.replace(/\.[^.]+$/, '');
        return `
          <div class="m3-conn-card">
            <div class="mono" style="font-size:0.7188rem;color:#0094d9;">2026-12-18 · ${c.node.kind === 'folder' ? 'DIR' : formatBytes(c.node.sizeBytes)} · ${c.rel}</div>
            <strong class="mono" style="font-size:0.8438rem;color:#f5fcff;word-break:break-word;">/${folderPart} &gt; ${stem}</strong>
            <div style="font-size:0.6875rem;color:#b8bec2;">Semantic edge linking ${selectedNode.label} with ${c.node.label} inside cluster ${c.node.cluster}.</div>
            <div style="display:flex;gap:0.25rem;flex-wrap:wrap;">
              ${(c.node.tags || []).slice(0, 3).map((t, ti) => `<span class="hds-tag ${ti === 0 ? 'hds-tag-yellow' : ''}">${t}</span>`).join('')}
            </div>
            <div style="display:flex;gap:0.5rem;margin-top:0.125rem;">
              <button class="hds-btn hds-btn-outline hds-btn-sm" data-m3-focus="${c.node.id}" style="flex:1;" type="button">Inspect Node</button>
              <button class="hds-btn hds-btn-outline hds-btn-sm" data-m3-trace="${c.node.id}" data-m3-path="${c.node.path}" style="flex:1;${tracedNodeId === c.node.id ? 'border-color:#fff200;color:#fff200;' : ''}" type="button">Trace Lineage</button>
            </div>
          </div>
        `;
      }).join('')}
    `;

    right.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:0.625rem;">
        <div class="mono" style="font-size:0.75rem;color:#fff200;">SEMANTIC INSPECTOR</div>
        <strong class="mono" style="font-size:0.9688rem;color:#f5fcff;word-break:break-word;">${selectedNode.label}</strong>
        <div class="mono" style="font-size:0.75rem;color:#b8bec2;line-height:1.55;word-break:break-all;">
          Path: /${selectedNode.path}<br/>
          Size: ${formatBytes(selectedNode.sizeBytes)} · Modified: 2026-12-18<br/>
          CRS: EPSG:4326 · Hub Score: ${selectedNode.hubScore}
        </div>
        ${selectedNode.kind === 'file' ? `
          <button class="hds-btn hds-btn-cyan-outline hds-btn-sm" id="m3-preview-btn" type="button" style="align-self:flex-start;">
            ${iconSvg('eye', 13)} Preview File Contents
          </button>
        ` : ''}
      </div>

      <div style="display:flex;flex-direction:column;gap:0.625rem;">
        ${selectedNode.kind === 'file' ? `
          <a class="hds-btn hds-btn-primary" href="${api.downloadUrl(selectedNode.path)}" download>${iconSvg('download', 14)} Download File</a>
          <button class="hds-btn hds-btn-outline" id="m3-mount" type="button">Mount in GPU Notebook</button>
          <button class="hds-btn hds-btn-outline" id="m3-move" type="button">Move / Copy to Folder</button>
          <button class="hds-btn hds-btn-outline" id="m3-deeplink" type="button">Copy Deep Link</button>
          <button class="hds-btn hds-btn-danger" id="m3-del" type="button">Delete File</button>
        ` : `<button class="hds-btn hds-btn-primary" id="m3-open-dir" type="button">Open Folder in Table</button>`}
      </div>
    `;

    left.querySelectorAll('[data-m3-focus]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedNode = nodeById.get(b.getAttribute('data-m3-focus'));
        tracedNodeId = null;
        store.set({ node: selectedNode.path });
        renderPanels();
        draw();
      });
    });

    left.querySelectorAll('[data-m3-trace]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-m3-trace');
        const fp = b.getAttribute('data-m3-path');
        if (tracedNodeId === id && fp) {
          showPreviewModal(fp);
          return;
        }
        tracedNodeId = id;
        showToast(`Tracing lineage path for '${nodeById.get(id)?.label || id}' (click again to preview)`, 'info');
        renderPanels();
        draw();
      });
    });

    right.querySelector('#m3-preview-btn')?.addEventListener('click', () => showPreviewModal(selectedNode.path));
    right.querySelector('#m3-mount')?.addEventListener('click', () => {
      attachToHost({ name: selectedNode.label, path: selectedNode.path, bbox: selectedNode.bbox });
      showToast(`Mounted '${selectedNode.label}' in GPU Notebook & Raptor View`, 'success');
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
      const litSel = selectedNode && (e.source === selectedNode.id || e.target === selectedNode.id);
      const litTrace = tracedNodeId && (e.source === tracedNodeId || e.target === tracedNodeId);
      ctx.strokeStyle = litTrace ? '#fff200' : litSel ? 'rgba(0, 148, 217, 0.8)' : 'rgba(184, 190, 194, 0.24)';
      ctx.lineWidth = litTrace ? 2.4 : litSel ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + a.x * cam.zoom, cy + a.y * cam.zoom);
      ctx.lineTo(cx + b.x * cam.zoom, cy + b.y * cam.zoom);
      ctx.stroke();
    }

    for (const n of simNodes) {
      if (!vis(n)) continue;
      const sx = cx + n.x * cam.zoom;
      const sy = cy + n.y * cam.zoom;
      const isMajor = n.id === 'root' || n.hubScore >= 88;
      const r = isMajor ? 15 : n.kind === 'folder' ? 7 : 4.5;
      const isSel = selectedNode?.id === n.id;
      const isTrace = tracedNodeId === n.id;
      const isHov = hoveredNode?.id === n.id;

      ctx.fillStyle = isSel || isTrace ? '#fff200' : (CLUSTER_ANCHORS[n.cluster]?.color || '#0094d9');
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isSel || isTrace || isHov ? '#ffffff' : 'rgba(255,255,255,0.65)';
      ctx.lineWidth = isMajor || isSel || isHov ? 1.6 : 0.8;
      ctx.stroke();

      if (n.hubScore >= 88 || isSel || isHov || isTrace) {
        ctx.font = '11.5px "JetBrains Mono", monospace';
        const w = ctx.measureText(n.label).width + 14;
        ctx.fillStyle = '#2a2e32';
        ctx.beginPath();
        ctx.roundRect(sx - w / 2, sy + r + 6, w, 22, 6);
        ctx.fill();
        ctx.strokeStyle = isSel || isTrace ? '#fff200' : '#0094d9';
        ctx.lineWidth = isSel || isTrace ? 1.5 : 1;
        ctx.stroke();
        ctx.fillStyle = '#f5fcff';
        ctx.textAlign = 'center';
        ctx.fillText(n.label, sx, sy + r + 21);
      }
    }

    if (showMinimap) {
      const mm = stage.querySelector('#m3-minimap');
      const mctx = mm.getContext('2d');
      mm.width = 140; mm.height = 96;
      mctx.clearRect(0, 0, 140, 96);
      for (const n of simNodes) {
        mctx.fillStyle = n.id === selectedNode?.id ? '#fff200' : '#0094d9';
        mctx.fillRect(70 + n.x * 0.22, 48 + n.y * 0.16, 3, 3);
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
    hoveredNode = simNodes.find((n) => Math.hypot(n.x - mx, n.y - my) < 16) || null;
    draw();
  });
  canvas.addEventListener('click', () => {
    if (hoveredNode) {
      selectedNode = hoveredNode;
      tracedNodeId = null;
      store.set({ node: selectedNode.path });
      renderPanels();
      draw();
    }
  });
  canvas.addEventListener('dblclick', () => {
    if (hoveredNode && hoveredNode.kind === 'file') showPreviewModal(hoveredNode.path);
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.zoom = Math.max(0.4, Math.min(3, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); draw(); }, { passive: false });

  stage.querySelector('#m3-zoom-in').addEventListener('click', () => { cam.zoom = Math.min(3, cam.zoom * 1.2); draw(); });
  stage.querySelector('#m3-zoom-out').addEventListener('click', () => { cam.zoom = Math.max(0.4, cam.zoom * 0.85); draw(); });
  stage.querySelector('#m3-fit').addEventListener('click', () => { cam = { x: 0, y: 0, zoom: 1 }; draw(); });
  stage.querySelector('#m3-minimap-btn').addEventListener('click', (e) => {
    showMinimap = !showMinimap;
    e.currentTarget.classList.toggle('active', showMinimap);
    stage.querySelector('#m3-minimap').classList.toggle('hidden', !showMinimap);
    draw();
  });
  stage.querySelector('#m3-physics-btn').addEventListener('click', (e) => {
    showPhysics = !showPhysics;
    e.currentTarget.classList.toggle('active', showPhysics);
    stage.querySelector('#m3-physics-pop').classList.toggle('hidden', !showPhysics);
  });
  stage.querySelector('#m3-phys-close').addEventListener('click', () => {
    showPhysics = false;
    stage.querySelector('#m3-physics-btn').classList.remove('active');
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
