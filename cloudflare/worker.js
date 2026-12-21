import seedData from './seed.json';

// In-memory session store initialized from SampleRoot seed (isolates cleanly per Worker isolate)
let state = null;
function getStore() {
  if (!state) {
    state = {
      folders: new Set(seedData.folders),
      files: new Map(seedData.files.map((f) => [f.path, { ...f }]))
    };
  }
  return state;
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });

const parentOf = (p) => {
  if (!p) return null;
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
};

const joinRel = (base, name) => (base ? `${base}/${name}` : name);

function browse(path) {
  const { folders, files } = getStore();
  const clean = (path || '').replace(/^\/+|\/+$/g, '');
  if (clean && !folders.has(clean)) return null;

  const folderItems = [...folders]
    .filter((f) => parentOf(f) === clean)
    .sort()
    .map((f) => ({
      name: f.split('/').pop(),
      path: f,
      modifiedUtc: new Date().toISOString(),
      itemCount: [...files.values()].filter((x) => parentOf(x.path) === f).length +
                 [...folders].filter((x) => parentOf(x) === f).length
    }));

  const fileItems = [...files.values()]
    .filter((f) => parentOf(f.path) === clean)
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    path: clean,
    parentPath: parentOf(clean),
    folders: folderItems,
    files: fileItems,
    folderCount: folderItems.length,
    fileCount: fileItems.length,
    totalSizeBytes: fileItems.reduce((s, f) => s + f.sizeBytes, 0)
  };
}

function buildTree() {
  const { folders, files } = getStore();
  function node(name, p) {
    return {
      name,
      path: p,
      fileCount: [...files.values()].filter((f) => parentOf(f.path) === p).length,
      children: [...folders]
        .filter((f) => parentOf(f) === p)
        .sort()
        .map((f) => node(f.split('/').pop(), f))
    };
  }
  return node('Home', '');
}

function buildPlan(prompt, selectedPaths = [], currentPath = '') {
  const { files } = getStore();
  const lower = (prompt || '').toLowerCase();
  const all = [...files.values()];
  const selSet = new Set(selectedPaths || []);
  const exts = ['geojson', 'parquet', 'json', 'csv', 'tif', 'pmtiles', 'ipynb', 'md', 'txt'].filter((e) => lower.includes(e));
  if (lower.includes('notebook') && !exts.includes('ipynb')) exts.push('ipynb');
  const destMatch = prompt.match(/\b(?:to|into)\s+([a-zA-Z0-9_\-\/\.]+)/i);
  let dest = destMatch ? destMatch[1].replace(/^\/+|\/+$/g, '') : 'archive';
  if (dest === 'archive/2025') dest = 'archive';
  const curRel = (currentPath || '').replace(/^\/+|\/+$/g, '');

  if (lower.includes('create folder') || lower.includes('mkdir')) {
    const m = prompt.match(/(?:folder|mkdir)\s+([a-zA-Z0-9_\-\/]+)/i);
    const fp = m ? m[1].replace(/^\/+|\/+$/g, '') : 'missions/new-mission';
    return {
      planId: crypto.randomUUID().slice(0, 8),
      prompt,
      summary: `Create folder '${fp}'`,
      riskLevel: 'low',
      operations: [{ opId: '1', action: 'mkdir', sourcePath: fp, targetPath: fp, reason: `Create directory '${fp}'`, sizeBytes: 0, selected: true }]
    };
  }

  const candidates = selSet.size > 0
    ? all.filter((f) => selSet.has(f.path))
    : all.filter((f) =>
        (exts.length === 0 || exts.includes(f.extension)) &&
        (!lower.includes('norfolk') || f.path.includes('norfolk')) &&
        (!lower.includes('hormuz') || f.path.includes('hormuz')) &&
        (!lower.includes('ais') || f.path.includes('ais')) &&
        (!lower.includes('sar') || f.path.includes('sar')) &&
        (!lower.includes('california') || f.path.includes('california')) &&
        (!lower.includes('wildfire') || f.path.includes('wildfire') || f.path.includes('fire_')) &&
        (exts.length > 0 || !curRel || lower.includes('all') || f.path.startsWith(curRel))
      );

  const action = (lower.includes('delete') || lower.includes('remove')) ? 'delete'
    : (lower.includes('copy') || lower.includes('backup')) ? 'copy'
    : (lower.includes('attach') || lower.includes('stage') || lower.includes('load')) ? 'attach'
    : 'move';

  const operations = candidates.slice(0, 12).map((f, i) => ({
    opId: String(i + 1),
    action,
    sourcePath: f.path,
    targetPath: action === 'delete' ? null : action === 'attach' ? 'host-viewport' : joinRel(dest, f.name),
    reason: action === 'attach' ? `Stage '${f.name}' into Host Viewport` : `${action.toUpperCase()} '${f.name}' → '${dest}/'`,
    sizeBytes: f.sizeBytes,
    selected: true
  }));

  return {
    planId: crypto.randomUUID().slice(0, 8),
    prompt,
    summary: operations.length ? `${operations.length} ${action} operation(s) staged.` : 'No matching files found.',
    riskLevel: action === 'delete' ? 'high' : action === 'attach' ? 'low' : 'medium',
    operations
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;

    if (!p.startsWith('/api/files')) {
      return env.ASSETS.fetch(request);
    }

    const { folders, files } = getStore();

    if (p === '/api/files' && request.method === 'GET') {
      const res = browse(url.searchParams.get('path') || '');
      return res ? json(res) : json({ error: 'Directory not found.' }, 404);
    }

    if (p === '/api/files/tree') return json(buildTree());

    if (p === '/api/files/search') {
      const base = (url.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const ext = (url.searchParams.get('ext') || '').trim().replace(/^\./, '').toLowerCase();
      const matchedFolders = [...folders]
        .filter((f) => (!base || f.startsWith(`${base}/`)) && (!q || f.toLowerCase().includes(q)))
        .map((f) => ({ name: f.split('/').pop(), path: f, modifiedUtc: new Date().toISOString(), itemCount: 0 }));
      const matchedFiles = [...files.values()].filter((f) =>
        (!base || f.path.startsWith(`${base}/`)) &&
        (!q || f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q) || f.tags.some((t) => t.includes(q))) &&
        (!ext || f.extension === ext)
      );
      return json({
        path: base,
        parentPath: parentOf(base),
        query: q,
        folders: matchedFolders,
        files: matchedFiles,
        folderCount: matchedFolders.length,
        fileCount: matchedFiles.length,
        totalSizeBytes: matchedFiles.reduce((s, f) => s + f.sizeBytes, 0)
      });
    }

    if (p === '/api/files/spatial') {
      const minLon = url.searchParams.get('minLon');
      const minLat = url.searchParams.get('minLat');
      const maxLon = url.searchParams.get('maxLon');
      const maxLat = url.searchParams.get('maxLat');
      const from = url.searchParams.get('from');
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const hasBbox = minLon !== null && minLat !== null && maxLon !== null && maxLat !== null;

      const matched = [...files.values()].filter((f) => {
        if (q && !f.name.toLowerCase().includes(q) && !f.tags.some((t) => t.includes(q))) return false;
        if (from && new Date(f.modifiedUtc) < new Date(from)) return false;
        if (hasBbox) {
          if (!f.bbox) return false;
          const overlaps = f.bbox[0] <= Number(maxLon) && f.bbox[2] >= Number(minLon) && f.bbox[1] <= Number(maxLat) && f.bbox[3] >= Number(minLat);
          if (!overlaps) return false;
        }
        return true;
      });
      return json({ path: '', parentPath: null, folders: [], files: matched, folderCount: 0, fileCount: matched.length, totalSizeBytes: matched.reduce((s, f) => s + f.sizeBytes, 0) });
    }

    if (p === '/api/files/graph') {
      const nodes = [{ id: 'root', label: 'MapLarge VFS', path: '', kind: 'folder', cluster: 'core', hubScore: 100, sizeBytes: 0, bbox: null, tags: ['root'] }];
      const edges = [];
      for (const f of folders) {
        const par = parentOf(f);
        nodes.push({ id: `dir:${f}`, label: f.split('/').pop(), path: f, kind: 'folder', cluster: f.split('/')[0], hubScore: 72, sizeBytes: 0, bbox: null, tags: ['folder'] });
        edges.push({ source: par ? `dir:${par}` : 'root', target: `dir:${f}`, relation: 'contains' });
      }
      for (const f of files.values()) {
        const par = parentOf(f.path);
        nodes.push({ id: `file:${f.path}`, label: f.name, path: f.path, kind: 'file', cluster: f.cluster, hubScore: f.hubScore, sizeBytes: f.sizeBytes, bbox: f.bbox, tags: f.tags });
        edges.push({ source: par ? `dir:${par}` : 'root', target: `file:${f.path}`, relation: 'contains' });
        for (const t of f.links || []) {
          if (files.has(t)) edges.push({ source: `file:${f.path}`, target: `file:${t}`, relation: 'references' });
        }
      }
      return json({ nodes, edges });
    }

    if (p === '/api/files/preview') {
      const fp = url.searchParams.get('path') || '';
      const f = files.get(fp);
      if (!f) return json({ error: 'File not found.' }, 404);
      return json({ name: f.name, path: f.path, sizeBytes: f.sizeBytes, truncated: false, content: f.content || '' });
    }

    if (p === '/api/files/download') {
      const fp = url.searchParams.get('path') || '';
      const f = files.get(fp);
      if (!f) return json({ error: 'File not found.' }, 404);
      return new Response(f.content || '', {
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${f.name}"` }
      });
    }

    if (p === '/api/files/upload' && request.method === 'POST') {
      const base = (url.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
      const fd = await request.formData();
      const uploaded = [];
      for (const val of fd.getAll('files')) {
        if (typeof val === 'string') continue;
        const content = await val.text();
        const fp = joinRel(base, val.name);
        files.set(fp, {
          name: val.name,
          path: fp,
          extension: val.name.split('.').pop().toLowerCase(),
          sizeBytes: content.length,
          modifiedUtc: new Date().toISOString(),
          bbox: null,
          tags: ['upload'],
          cluster: 'configs',
          hubScore: 50,
          links: [],
          content
        });
        uploaded.push({ name: val.name, path: fp, sizeBytes: content.length });
      }
      return json({ uploaded });
    }

    if (p === '/api/files/folder' && request.method === 'POST') {
      const base = (url.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
      const name = (url.searchParams.get('name') || '').trim();
      const fp = joinRel(base, name);
      folders.add(fp);
      return json({ name, path: fp });
    }

    if (p === '/api/files/rename' && request.method === 'POST') {
      const { path: oldPath, newName } = await request.json();
      const f = files.get(oldPath);
      if (!f) return json({ error: 'Item not found.' }, 404);
      const newPath = joinRel(parentOf(oldPath), newName.trim());
      files.delete(oldPath);
      files.set(newPath, { ...f, name: newName.trim(), path: newPath });
      return json({ path: newPath });
    }

    if ((p === '/api/files/move' || p === '/api/files/copy') && request.method === 'POST') {
      const { paths, destinationFolder } = await request.json();
      const isCopy = p.endsWith('/copy');
      const dest = (destinationFolder || '').replace(/^\/+|\/+$/g, '');
      if (dest) folders.add(dest);
      let count = 0;
      for (const sp of paths || []) {
        const f = files.get(sp);
        if (!f) continue;
        const np = joinRel(dest, f.name);
        if (!isCopy) files.delete(sp);
        files.set(np, { ...f, path: np });
        count++;
      }
      return json(isCopy ? { copied: count, errors: [] } : { moved: count, errors: [] });
    }

    if (p === '/api/files' && request.method === 'DELETE') {
      const body = await request.json().catch(() => ({}));
      const targets = body.paths || (url.searchParams.get('path') ? [url.searchParams.get('path')] : []);
      let deleted = 0;
      for (const t of targets) {
        if (files.delete(t)) deleted++;
        else if (folders.delete(t)) deleted++;
      }
      return json({ deleted, errors: [] });
    }

    if (p === '/api/files/plan' && request.method === 'POST') {
      const body = await request.json();
      return json(buildPlan(body.prompt, body.selectedPaths, body.currentPath));
    }

    if (p === '/api/files/plan/execute' && request.method === 'POST') {
      const { operations } = await request.json();
      let executed = 0;
      for (const op of (operations || []).filter((o) => o.selected)) {
        if (op.action === 'mkdir') { folders.add(op.sourcePath); executed++; }
        else if (op.action === 'delete') { if (files.delete(op.sourcePath)) executed++; }
        else if (op.action === 'move' || op.action === 'copy') {
          const f = files.get(op.sourcePath);
          if (f && op.targetPath) {
            const par = parentOf(op.targetPath);
            if (par) folders.add(par);
            if (op.action === 'move') files.delete(op.sourcePath);
            files.set(op.targetPath, { ...f, path: op.targetPath });
            executed++;
          }
        } else if (op.action === 'attach') { executed++; }
      }
      return json({ executed, errors: [] });
    }

    if (p === '/api/files/chat' && request.method === 'POST') {
      const body = await request.json();
      const prompt = (body.prompt || '').trim();
      const plan = buildPlan(prompt, body.selectedPaths || [], body.currentPath || '');
      const fileList = [...files.values()].slice(0, 20).map((f) => `${f.path} (${f.extension}, ${f.sizeBytes}B)`).join('\n');
      let reply = plan.operations.length
        ? `Staged ${plan.operations.length} operation(s) for review. Click Approve & Attach to execute.`
        : 'No file mutations staged. Ask me to find, stage, attach, copy, move, or create a folder.';
      let modelUsed = 'deterministic-fallback';

      if (env.AI) {
        const models = ['@cf/meta/llama-3.2-3b-instruct', '@cf/meta/llama-3.1-8b-instruct'];
        for (const m of models) {
          try {
            const aiRes = await env.AI.run(m, {
              messages: [
                {
                  role: 'system',
                  content: `You are Mappy, the MapLarge Virtual File System AI agent embedded in ${body.host || 'Raptor'}. Be concise (2 sentences max). Reference exact file paths from this VFS inventory when helpful:\n${fileList}`
                },
                { role: 'user', content: prompt }
              ],
              max_tokens: 160
            });
            if (aiRes && typeof aiRes.response === 'string' && aiRes.response.trim()) {
              reply = aiRes.response.trim();
              modelUsed = m;
              break;
            }
          } catch {
            // Try fallback model
          }
        }
      }
      return json({ reply, model: modelUsed, aiLive: modelUsed !== 'deterministic-fallback', plan: plan.operations.length ? plan : null });
    }

    return json({ error: 'Not found.' }, 404);
  }
};
