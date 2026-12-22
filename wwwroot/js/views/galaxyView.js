import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { makeDraggable } from '../drag.js';
import { showToast, showPreviewModal, showMoveCopyModal, showDeleteConfirmModal } from '../modals.js';

const CLUSTER_ANCHORS = {
  core: { x: 0, y: -12, z: 0, color: '#fff200' },
  geoparquet: { x: -140, y: -110, z: 65, color: '#fff200' },
  raptor: { x: 145, y: -110, z: -55, color: '#0094d9' },
  skills: { x: -145, y: 110, z: -65, color: '#fff200' },
  maritime: { x: 145, y: 105, z: 65, color: '#0094d9' },
  configs: { x: 175, y: -5, z: 35, color: '#b8bec2' },
  sar: { x: -180, y: -10, z: 30, color: '#f97316' },
  aviation: { x: 15, y: 165, z: -45, color: '#22c55e' },
  missions: { x: -10, y: -175, z: 45, color: '#db2777' }
};

export async function renderGalaxyView(stage) {
  const graph = await api.graph();
  const nodes = graph.nodes || [];
  const edges = graph.edges || [];

  let showPhysics = false;
  let gravity = 0.45;
  let attraction = 0.72;
  let repulsion = 100;
  let filterQuery = '';
  let selectedNode = nodes.find((n) => n.path === store.state.node) || nodes.find((n) => n.hubScore >= 90) || nodes[0];
  let tracedNodeId = null;
  let hoveredNode = null;
  let cam = { x: 0, y: 0, zoom: 1, rotX: 0.16, rotY: -0.22 };
  let animFrame = null;

  const computePositions = () => {
    const counts = {};
    const spreadScale = (repulsion / 100) * (1.25 - gravity * 0.45) * (1.15 - attraction * 0.25);
    return nodes.map((n) => {
      if (n.id === 'root') return { ...n, x: 0, y: -16, z: 0 };
      const anchor = CLUSTER_ANCHORS[n.cluster] || { x: 0, y: 0, z: 0, color: '#0094d9' };
      const idx = counts[n.cluster] || 0;
      counts[n.cluster] = idx + 1;
      const isMajorHub = n.hubScore >= 88;
      const ang = (idx * 2.39996) + (anchor.x * 0.01);
      const elev = ((idx % 5) - 2) * 26 * spreadScale;
      const r = (isMajorHub ? 54 : n.kind === 'folder' ? 72 : 90 + (idx % 3) * 24) * spreadScale;
      return {
        ...n,
        x: anchor.x * spreadScale + Math.cos(ang) * r,
        y: anchor.y * spreadScale + Math.sin(ang) * r,
        z: anchor.z * spreadScale + elev
      };
    });
  };

  let simNodes = computePositions();
  let nodeById = new Map(simNodes.map((n) => [n.id, n]));

  stage.innerHTML = `
    <div class="m3-galaxy-modal">
      <canvas class="m3-canvas" id="m3-canvas" title="Left-drag: pan · Right-drag: 3D rotate · Scroll: zoom"></canvas>

      <aside class="m3-left-panel" id="m3-left-panel"></aside>
      <aside class="m3-right-panel" id="m3-right-panel"></aside>

      <!-- Graph Physics & Filters Popover (Figma 04C exact layout) -->
      <div class="m3-physics-pop ${showPhysics ? '' : 'hidden'}" id="m3-physics-pop">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:0.875rem;font-weight:700;color:#f5fcff;">Graph Physics &amp; Filters</strong>
          <button id="m3-phys-reset" type="button" style="background:transparent;border:none;color:#0094d9;font-size:0.75rem;font-weight:600;cursor:pointer;padding:0;">Reset</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:0.25rem;">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.75rem;">
            <span class="mono" style="color:#b8bec2;">gravity</span>
            <span class="mono" id="m3-gravity-val" style="color:#fff200;font-weight:700;">${gravity.toFixed(2)}</span>
          </div>
          <input type="range" id="m3-gravity" min="0.1" max="1.0" step="0.01" value="${gravity}" style="accent-color:#0094d9;width:100%;" />
        </div>

        <div style="display:flex;flex-direction:column;gap:0.25rem;">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.75rem;">
            <span class="mono" style="color:#b8bec2;">attraction</span>
            <span class="mono" id="m3-attraction-val" style="color:#fff200;font-weight:700;">${attraction.toFixed(2)}</span>
          </div>
          <input type="range" id="m3-attraction" min="0.1" max="1.0" step="0.01" value="${attraction}" style="accent-color:#0094d9;width:100%;" />
        </div>

        <div style="display:flex;flex-direction:column;gap:0.25rem;">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.75rem;">
            <span class="mono" style="color:#b8bec2;">repulsion</span>
            <span class="mono" id="m3-repulsion-val" style="color:#fff200;font-weight:700;">${repulsion}</span>
          </div>
          <input type="range" id="m3-repulsion" min="40" max="220" step="5" value="${repulsion}" style="accent-color:#0094d9;width:100%;" />
        </div>

        <div style="display:flex;flex-direction:column;gap:0.375rem;">
          <label class="mono" for="m3-filter-input" style="font-size:0.75rem;color:#b8bec2;">filter nodes</label>
          <div style="position:relative;display:flex;align-items:center;">
            <span style="position:absolute;left:0.625rem;color:#b8bec2;pointer-events:none;display:inline-flex;">${iconSvg('search', 16)}</span>
            <input class="hds-input" id="m3-filter-input" placeholder="ex. geoparquet, ais, mlflow" value="${filterQuery}" style="width:100%;height:2.5rem;padding-left:2.125rem;background:#0b0f12;border-color:#2a2e32;font-size:0.75rem;" />
          </div>
        </div>
      </div>

      <!-- Bottom-Center Galaxy Controls Toolbar (Figma 04C: +, Fit, -, Physics & Filters) -->
      <div class="m3-controls-bar" role="toolbar" aria-label="Graph Controls">
        <button class="m3-ctrl-btn" id="m3-zoom-in" type="button" title="Zoom In">+</button>
        <button class="m3-ctrl-btn" id="m3-fit" type="button">Fit</button>
        <button class="m3-ctrl-btn" id="m3-zoom-out" type="button" title="Zoom Out">-</button>
        <button class="m3-ctrl-btn" id="m3-physics-btn" type="button">${iconSvg('sliders', 14)} Physics &amp; Filters</button>
      </div>
    </div>
  `;

  const project3D = (n, width, height) => {
    const cy = Math.cos(cam.rotY), sy = Math.sin(cam.rotY);
    const cx = Math.cos(cam.rotX), sx = Math.sin(cam.rotX);
    const x1 = n.x * cy - n.z * sy;
    const z1 = n.x * sy + n.z * cy;
    const y2 = n.y * cx - z1 * sx;
    const z2 = n.y * sx + z1 * cx;
    const fov = 680;
    const depth = Math.max(120, fov + z2);
    const scale = (fov / depth) * cam.zoom;
    return {
      sx: width / 2 + cam.x + x1 * scale,
      sy: height / 2 + cam.y + y2 * scale,
      z: z2,
      scale
    };
  };

  const animateFocusNode = (node) => {
    if (!node) return;
    if (animFrame) cancelAnimationFrame(animFrame);
    const targetRotY = Math.atan2(-node.x, Math.max(100, 320 + node.z));
    const targetRotX = Math.max(-0.6, Math.min(0.6, node.y / 500));
    const start = { ...cam };
    const endZoom = Math.max(cam.zoom, 1.35);
    const t0 = performance.now();
    const dur = 450;

    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const ease = 1 - Math.pow(1 - p, 3);
      cam.rotY = start.rotY + (targetRotY - start.rotY) * ease;
      cam.rotX = start.rotX + (targetRotX - start.rotX) * ease;
      cam.zoom = start.zoom + (endZoom - start.zoom) * ease;

      const rect = canvas.getBoundingClientRect();
      const proj = project3D(node, rect.width, rect.height);
      cam.x += (rect.width / 2 - proj.sx) * ease * 0.45;
      cam.y += (rect.height / 2 - proj.sy) * ease * 0.45;
      draw();
      if (p < 1) animFrame = requestAnimationFrame(step);
    };
    animFrame = requestAnimationFrame(step);
  };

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
      <div id="m3-left-drag" style="display:flex;align-items:center;gap:0.5rem;">
        <span style="color:#b8bec2;display:inline-flex;">${iconSvg('dotsVertical', 16)}</span>
        <span class="mono" style="font-size:0.75rem;color:#fff200;">RELATIONAL CONNECTIONS (${neighbors.length})</span>
      </div>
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
        <div id="m3-right-drag" style="display:flex;align-items:center;gap:0.5rem;">
          <span style="color:#b8bec2;display:inline-flex;">${iconSvg('dotsVertical', 16)}</span>
          <span class="mono" style="font-size:0.75rem;color:#fff200;">SEMANTIC INSPECTOR</span>
        </div>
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
          <button class="hds-btn hds-btn-outline" id="m3-mount" type="button">${iconSvg('terminal', 14)} Mount in GPU Notebook</button>
          <button class="hds-btn hds-btn-outline" id="m3-move" type="button">${iconSvg('copy', 14)} Move / Copy to Folder</button>
          <button class="hds-btn hds-btn-outline" id="m3-deeplink" type="button">${iconSvg('link', 14)} Copy Deep Link</button>
          <button class="hds-btn hds-btn-danger" id="m3-del" type="button">${iconSvg('trash', 14)} Delete File</button>
        ` : `<button class="hds-btn hds-btn-primary" id="m3-open-dir" type="button">Open Folder in Table</button>`}
      </div>
    `;

    makeDraggable(left, left.querySelector('#m3-left-drag'));
    makeDraggable(right, right.querySelector('#m3-right-drag'));

    left.querySelectorAll('[data-m3-focus]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedNode = nodeById.get(b.getAttribute('data-m3-focus'));
        tracedNodeId = null;
        store.set({ node: selectedNode.path });
        renderPanels();
        animateFocusNode(selectedNode);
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
  let dragModeBtn = null; // 'pan' | 'rotate'
  let last = { x: 0, y: 0 };
  let projectedCache = [];

  const matchesFilter = (n) => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return true;
    return (n.label || '').toLowerCase().includes(q)
      || (n.cluster || '').toLowerCase().includes(q)
      || (n.tags || []).some((t) => t.toLowerCase().includes(q));
  };

  const draw = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const projMap = new Map();
    for (const n of simNodes) {
      projMap.set(n.id, { node: n, ...project3D(n, rect.width, rect.height), match: matchesFilter(n) });
    }

    for (const e of edges) {
      const pa = projMap.get(e.source);
      const pb = projMap.get(e.target);
      if (!pa || !pb) continue;
      if (filterQuery.trim() && !pa.match && !pb.match) continue;
      const litSel = selectedNode && (e.source === selectedNode.id || e.target === selectedNode.id);
      const litTrace = tracedNodeId && (e.source === tracedNodeId || e.target === tracedNodeId);
      ctx.strokeStyle = litTrace ? '#fff200' : litSel ? 'rgba(0, 148, 217, 0.82)' : 'rgba(184, 190, 194, 0.22)';
      ctx.lineWidth = litTrace ? 2.4 : litSel ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.lineTo(pb.sx, pb.sy);
      ctx.stroke();
    }

    projectedCache = [...projMap.values()].sort((a, b) => b.z - a.z);
    for (const item of projectedCache) {
      const { node: n, sx, sy, scale, match } = item;
      const isMajor = n.id === 'root' || n.hubScore >= 88;
      const baseR = isMajor ? 15 : n.kind === 'folder' ? 7 : 4.5;
      const r = Math.max(2.5, baseR * Math.min(1.4, Math.max(0.6, scale)));
      const isSel = selectedNode?.id === n.id;
      const isTrace = tracedNodeId === n.id;
      const isHov = hoveredNode?.id === n.id;

      ctx.globalAlpha = filterQuery.trim() && !match ? 0.16 : 1;
      ctx.fillStyle = isSel || isTrace ? '#fff200' : (CLUSTER_ANCHORS[n.cluster]?.color || '#0094d9');
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isSel || isTrace || isHov ? '#ffffff' : 'rgba(255,255,255,0.65)';
      ctx.lineWidth = isMajor || isSel || isHov ? 1.6 : 0.8;
      ctx.stroke();

      if ((n.hubScore >= 88 || isSel || isHov || isTrace || (filterQuery.trim() && match)) && ctx.globalAlpha > 0.5) {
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
      ctx.globalAlpha = 1;
    }
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => {
    if (animFrame) cancelAnimationFrame(animFrame);
    dragModeBtn = e.button === 2 ? 'rotate' : 'pan';
    last = { x: e.clientX, y: e.clientY };
    canvas.style.cursor = 'grabbing';
  });
  window.addEventListener('mouseup', () => {
    dragModeBtn = null;
    canvas.style.cursor = 'grab';
  });
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    if (dragModeBtn === 'pan') {
      cam.x += e.clientX - last.x;
      cam.y += e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY };
      draw();
      return;
    }
    if (dragModeBtn === 'rotate') {
      cam.rotY += (e.clientX - last.x) * 0.007;
      cam.rotX = Math.max(-1.2, Math.min(1.2, cam.rotX + (e.clientY - last.y) * 0.007));
      last = { x: e.clientX, y: e.clientY };
      draw();
      return;
    }
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let hit = null;
    for (let i = projectedCache.length - 1; i >= 0; i--) {
      const it = projectedCache[i];
      if (Math.hypot(it.sx - mx, it.sy - my) < 16) { hit = it.node; break; }
    }
    hoveredNode = hit;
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
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.zoom = Math.max(0.4, Math.min(3.2, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
    draw();
  }, { passive: false });

  stage.querySelector('#m3-zoom-in').addEventListener('click', () => { cam.zoom = Math.min(3.2, cam.zoom * 1.2); draw(); });
  stage.querySelector('#m3-zoom-out').addEventListener('click', () => { cam.zoom = Math.max(0.4, cam.zoom * 0.85); draw(); });
  stage.querySelector('#m3-fit').addEventListener('click', () => { cam = { x: 0, y: 0, zoom: 1, rotX: 0.16, rotY: -0.22 }; draw(); });
  stage.querySelector('#m3-physics-btn').addEventListener('click', (e) => {
    showPhysics = !showPhysics;
    e.currentTarget.classList.toggle('active', showPhysics);
    stage.querySelector('#m3-physics-pop').classList.toggle('hidden', !showPhysics);
  });

  const refreshPhysics = () => {
    simNodes = computePositions();
    nodeById = new Map(simNodes.map((n) => [n.id, n]));
    draw();
  };
  stage.querySelector('#m3-gravity').addEventListener('input', (e) => {
    gravity = Number(e.target.value);
    stage.querySelector('#m3-gravity-val').textContent = gravity.toFixed(2);
    refreshPhysics();
  });
  stage.querySelector('#m3-attraction').addEventListener('input', (e) => {
    attraction = Number(e.target.value);
    stage.querySelector('#m3-attraction-val').textContent = attraction.toFixed(2);
    refreshPhysics();
  });
  stage.querySelector('#m3-repulsion').addEventListener('input', (e) => {
    repulsion = Number(e.target.value);
    stage.querySelector('#m3-repulsion-val').textContent = String(repulsion);
    refreshPhysics();
  });
  stage.querySelector('#m3-filter-input').addEventListener('input', (e) => {
    filterQuery = e.target.value;
    draw();
  });
  stage.querySelector('#m3-phys-reset').addEventListener('click', () => {
    gravity = 0.45; attraction = 0.72; repulsion = 100; filterQuery = '';
    stage.querySelector('#m3-gravity').value = gravity;
    stage.querySelector('#m3-gravity-val').textContent = '0.45';
    stage.querySelector('#m3-attraction').value = attraction;
    stage.querySelector('#m3-attraction-val').textContent = '0.72';
    stage.querySelector('#m3-repulsion').value = repulsion;
    stage.querySelector('#m3-repulsion-val').textContent = '100';
    stage.querySelector('#m3-filter-input').value = '';
    refreshPhysics();
  });

  renderPanels();
  requestAnimationFrame(draw);
}
