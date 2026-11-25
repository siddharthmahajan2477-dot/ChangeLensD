const namePattern = /^(?:@[a-z\d._-]+\/)?[a-z\d._-]+$/i;
const modulePath = /^(?:node_modules\/(?:@[a-z\d._-]+\/)?[a-z\d._-]+)(?:\/node_modules\/(?:@[a-z\d._-]+\/)?[a-z\d._-]+)*$/i;

export function scanLockfile(lock) {
  const packages = lock?.packages;
  if (![2, 3].includes(lock?.lockfileVersion) || !packages || Array.isArray(packages) ||
      !packages[''] || typeof packages[''] !== 'object' || Array.isArray(packages[''])) {
    throw new Error('Only npm lockfile versions 2 and 3 with a root package are supported.');
  }
  const queue = [{ path: '', depth: 0, via: null }];
  const seen = new Set(['']);
  const dependencies = [];
  let missingEdges = 0;
  let inspectedEdges = 0;
  while (queue.length && dependencies.length < 400 && inspectedEdges < 4000) {
    const { path, depth, via } = queue.shift();
    const entry = packages[path];
    if (path) {
      const name = path.split('node_modules/').at(-1);
      const version = typeof entry.version === 'string' && /^[A-Za-z0-9._+-]{1,120}$/.test(entry.version) ? entry.version : null;
      dependencies.push({ name, version, depth, via });
    }
    const declared = { ...entry.dependencies, ...entry.optionalDependencies, ...entry.peerDependencies,
      ...(depth === 0 ? entry.devDependencies : {}) };
    for (const name of Object.keys(declared)) {
      if (++inspectedEdges > 4000) break;
      let base = path;
      let found = null;
      if (namePattern.test(name)) {
        while (true) {
          const candidate = (base ? base + '/' : '') + 'node_modules/' + name;
          if (modulePath.test(candidate) && Object.hasOwn(packages, candidate)) { found = candidate; break; }
          if (!base) break;
          base = base.includes('/node_modules/') ? base.slice(0, base.lastIndexOf('/node_modules/')) : '';
        }
      }
      if (!found || !packages[found] || typeof packages[found] !== 'object' ||
          Array.isArray(packages[found]) || packages[found].link === true) { missingEdges++; continue; }
      if (!seen.has(found)) {
        seen.add(found);
        queue.push({ path: found, depth: depth + 1, via: depth ? path.split('node_modules/').at(-1) : null });
      }
    }
  }
  return { dependencies, total: dependencies.length, missingEdges,
    partial: missingEdges > 0 || queue.length > 0 || inspectedEdges >= 4000 };
}
