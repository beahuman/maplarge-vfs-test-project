import { api } from '../api.js';
import { store } from '../state.js';
import { iconSvg, formatBytes } from '../icons.js';
import { attachToHost } from '../host.js';
import { showToast, showPreviewModal } from '../modals.js';

const CLUSTER_COLORS = {
  core: '#fff200',
  maritime: '#0094d9',
  aviation: '#22c55e',
  sar: '#f97316',
  geoparquet: '#866ae0',
  raptor: '#4094f7',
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
  let searchQ = store.state.q || '';
  let selectedNode = nodes.find((n) => n.path === store.state.node) || nodes[0];
  let hoveredNode = null;
  let cam = { x: 0, y: 0, zoom: 1 };

  // Deterministic radial cluster layout
  const clusterAngles = {};
  clusters.forEach((c, idx) => {
    clusterAngles[c] = (idx / Math.max(1, clusters.length)) * Math.PI * 2;
  });

  const simNodes = nodes.map((n, idx) => {
    if (n.id === 'root') return { ...n, x: 0, y: 0 };
    const ang = clusterAngles[n.cluster] || 0;
    const baseR = n.kind === 'folder' ? 120 : 210 + (idx % 5) * 34;
    const jitter = ((idx * 37) % 100) / 100 - 0.5;
    return {
      ...n,
      x: Math.cos(ang + jitter * 0.55) * baseR,
      y: Math.sin(ang + jitter * 0.55) * baseR
    };
  });
  const nodeById = new Map(simNodes.map((n) => [n.id, n]));

  stage.innerHTML = `
    <div class="galaxy-layout">
      <canvas class="galaxy-canvas" id="galaxy-canvas"></canvas>

      <aside class="galaxy-float-left">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <strong>Semantic Galaxy</strong>
          <span class="hds-tag">${simNodes.length} nodes</span>
        </div>
        <input class="hds-input" id="gal-search" placeholder="Highlight nodes…" value="${searchQ.replace(/"/g, '&quot;')}" />
        <div class="sidebar-section-title">Clusters</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button class="hds-btn hds-btn-sm ${activeCluster === 'all' ? 'hds-btn-primary' : 'hds-btn-outline'}" data-cluster="all" type="button">All</button>
          ${clusters.map((c) => `
            <button class="hds-btn hds-btn-sm ${activeCluster === c ? 'hds-btn-primary' : 'hds-btn-outline'}" data-cluster="${c}" type="button">
              <span style="width:7px;height:7px;border-radius:50%;background:${CLUSTER_COLORS[c] || '#0094d9'}"></span> ${c}
            </button>
          `).join('')}
        </div>
        <div class="sidebar-section-title">Top Hub Nodes</div>
        <div style="display:flex;flex-direction:column;gap:4px;">
          ${simNodes.filter((n) => n.hubScore >= 80).slice(0, 8).map((n) => `
            <button class="tree-node-btn ${selectedNode?.id === n.id ? 'active' : ''}" data-pick-node="${n.id}" type="button">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${n.label}</span>
              <span class="hds-tag">${n.hubScore}</span>
            </button>
          `).join('')}
        </div>
      </aside>

      <aside class="galaxy-float-right" id="galaxy-inspector"></aside>
    </div>
  `;

  const renderInspector = () => {
    const ins = stage.querySelector('#galaxy-inspector');
    if (!selectedNode) return;
    const connected = edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id);
    ins.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span class="hds-tag hds-tag-accent">${selectedNode.cluster}</span>
        <span class="mono" style="font-size:11px;">Hub ${selectedNode.hubScore}</span>
      </div>
      <h3 style="margin:0;font-size:15px;word-break:break-word;">${selectedNode.label}</h3>
      <div class="mono" style="font-size:11px;color:var(--content-tertiary);word-break:break-all;">${selectedNode.path || '/'}</div>
      ${selectedNode.kind === 'file' ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="hds-btn hds-btn-priority hds-btn-sm" id="gal-attach" type="button">${iconSvg('layers', 13)} Attach to Host</button>
          <button class="hds-btn hds-btn-outline hds-btn-sm" id="gal-preview" type="button">${iconSvg('eye', 13)} Preview</button>
          <a class="hds-btn hds-btn-outline hds-btn-sm" href="${api.downloadUrl(selectedNode.path)}" download>${iconSvg('download', 13)} Download</a>
        </div>
      ` : ''}
      <div class="sidebar-section-title">Tags</div>
      <div style="display:flex;flex-wrap:wrap;gap:4px;">
        ${(selectedNode.tags || []).map((t) => `<span class="hds-tag">${t}</span>`).join('')}
      </div>
      <div class="sidebar-section-title">Connected Relations (${connected.length})</div>
      <div style="display:flex;flex-direction:column;gap:4px;">
        ${connected.slice(0, 14).map((e) => {
          const otherId = e.source === selectedNode.id ? e.target : e.source;
          const other = nodeById.get(otherId);
          if (!other) return '';
          return `
            <button class="tree-node-btn" data-jump-node="${other.id}" type="button">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${other.label}</span>
              <span class="hds-tag">${e.relation}</span>
            </button>
          `;
        }).join('')}
      </div>
    `;
    ins.querySelector('#gal-attach')?.addEventListener('click', () => {
      attachToHost({ name: selectedNode.label, path: selectedNode.path, bbox: selectedNode.bbox });
      showToast(`Attached '${selectedNode.label}' to Host View`, 'success');
    });
    ins.querySelector('#gal-preview')?.addEventListener('click', () => showPreviewModal(selectedNode.path));
    ins.querySelectorAll('[data-jump-node]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedNode = nodeById.get(b.getAttribute('data-jump-node'));
        store.set({ node: selectedNode.path });
        renderInspector();
        draw();
      });
    });
  };

  const canvas = stage.querySelector('#galaxy-canvas');
  let dragging = false;
  let last = { x: 0, y: 0 };

  const draw = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#070b0e';
    ctx.fillRect(0, 0, rect.width, rect.height);

    const cx = rect.width / 2 + cam.x;
    const cy = rect.height / 2 + cam.y;

    const isVisible = (n) => {
      if (activeCluster !== 'all' && n.cluster !== activeCluster && n.id !== 'root') return false;
      if (searchQ && !n.label.toLowerCase().includes(searchQ.toLowerCase()) && !n.tags?.some((t) => t.includes(searchQ.toLowerCase()))) return false;
      return true;
    };

    // Draw edges
    for (const e of edges) {
      const a = nodeById.get(e.source);
      const b = nodeById.get(e.target);
      if (!a || !b || !isVisible(a) || !isVisible(b)) continue;
      const isLit = selectedNode && (e.source === selectedNode.id || e.target === selectedNode.id);
      ctx.strokeStyle = isLit
        ? (e.relation === 'references' ? 'rgba(255, 242, 0, 0.75)' : 'rgba(0, 148, 217, 0.65)')
        : 'rgba(184, 190, 194, 0.14)';
      ctx.lineWidth = isLit ? 1.8 : 0.8;
      ctx.beginPath();
      ctx.moveTo(cx + a.x * cam.zoom, cy + a.y * cam.zoom);
      ctx.lineTo(cx + b.x * cam.zoom, cy + b.y * cam.zoom);
      ctx.stroke();
    }

    // Draw nodes + labels ONLY on top hubs (>= 82) or hovered/selected
    for (const n of simNodes) {
      if (!isVisible(n)) continue;
      const sx = cx + n.x * cam.zoom;
      const sy = cy + n.y * cam.zoom;
      const r = n.id === 'root' ? 11 : n.kind === 'folder' ? 7 : 4 + (n.hubScore / 100) * 5;
      const color = CLUSTER_COLORS[n.cluster] || '#0094d9';
      const isSel = selectedNode?.id === n.id;
      const isHov = hoveredNode?.id === n.id;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();

      if (isSel || isHov) {
        ctx.strokeStyle = '#fff200';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      if (n.hubScore >= 82 || isSel || isHov) {
        ctx.font = '11px "Aktiv Grotesk", sans-serif';
        const w = ctx.measureText(n.label).width + 10;
        ctx.fillStyle = 'rgba(8, 16, 20, 0.86)';
        ctx.fillRect(sx - w / 2, sy + r + 4, w, 18);
        ctx.strokeStyle = isSel ? '#fff200' : 'rgba(147, 150, 152, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx - w / 2, sy + r + 4, w, 18);
        ctx.fillStyle = '#f5fcff';
        ctx.textAlign = 'center';
        ctx.fillText(n.label, sx, sy + r + 16);
      }
    }
  };

  canvas.addEventListener('mousedown', (e) => { dragging = true; last = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('mouseup', () => { dragging = false; });
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    if (dragging) {
      cam.x += e.clientX - last.x;
      cam.y += e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY };
      draw();
      return;
    }
    const mx = (e.clientX - rect.left - rect.width / 2 - cam.x) / cam.zoom;
    const my = (e.clientY - rect.top - rect.height / 2 - cam.y) / cam.zoom;
    hoveredNode = simNodes.find((n) => Math.hypot(n.x - mx, n.y - my) < 14) || null;
    draw();
  });
  canvas.addEventListener('click', () => {
    if (hoveredNode) {
      selectedNode = hoveredNode;
      store.set({ node: selectedNode.path });
      renderInspector();
      draw();
    }
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.zoom = Math.max(0.4, Math.min(3.5, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
    draw();
  }, { passive: false });

  stage.querySelector('#gal-search').addEventListener('input', (e) => { searchQ = e.target.value; draw(); });
  stage.querySelectorAll('[data-cluster]').forEach((b) => {
    b.addEventListener('click', () => {
      activeCluster = b.getAttribute('data-cluster');
      stage.querySelectorAll('[data-cluster]').forEach((x) => x.className = `hds-btn hds-btn-sm ${x.getAttribute('data-cluster') === activeCluster ? 'hds-btn-primary' : 'hds-btn-outline'}`);
      draw();
    });
  });
  stage.querySelectorAll('[data-pick-node]').forEach((b) => {
    b.addEventListener('click', () => {
      selectedNode = nodeById.get(b.getAttribute('data-pick-node'));
      store.set({ node: selectedNode.path });
      renderInspector();
      draw();
    });
  });

  renderInspector();
  requestAnimationFrame(draw);
}
