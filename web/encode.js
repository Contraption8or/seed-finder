// Turns filter objects (from the builder or code) into the flat Int32Array the
// engine reads. Layout is documented in engine/engine.c ("Seed search").
export const HDR = 4, REC = 40, MAX_FILTERS = 32;
const CODES = { spawnBiome: 1, biome: 2, struct: 3, stronghold: 4, slime: 5, cluster: 6, spawnDist: 7, spawnHeight: 8, chests: 9 };
const LAYER_QY = { surface: 15, caves: 0, deep: -10 };

// opts.structOk(st) -> bool, opts.structLabel(st) -> name (both optional)
export function encodeFilters(filters, center, cx, cz, opts = {}) {
  const structOk = opts.structOk || (() => true);
  const label = opts.structLabel || ((st) => 'structure ' + st);
  const arr = new Int32Array(HDR + REC * MAX_FILTERS);
  arr[0] = center; arr[2] = cx; arr[3] = cz;
  let n = 0;
  const problems = [];
  for (const f of filters) {
    if (n >= MAX_FILTERS) { problems.push(`At most ${MAX_FILTERS} filters.`); break; }
    const b = HDR + n * REC;
    if ((f.type === 'spawnBiome' || f.type === 'biome') && !f.biomes.length) { problems.push('A biome filter has no biome selected.'); continue; }
    if ((f.type === 'struct' || f.type === 'cluster') && !structOk(f.st)) { problems.push(`${label(f.st)} does not exist in this version.`); continue; }
    arr[b] = CODES[f.type];
    switch (f.type) {
      case 'spawnBiome':
        arr[b + 1] = f.exclude ? 1 : 0;
        arr[b + 2] = !f.exclude && f.size > 0 ? f.size : 0; arr[b + 3] = f.sizePct || 90;
        break;
      case 'chests': arr[b + 2] = f.radius; arr[b + 3] = f.min; arr[b + 4] = f.size || 16; break;
      case 'spawnDist': arr[b + 2] = f.max; arr[b + 3] = f.min || 0; break;
      case 'spawnHeight': arr[b + 2] = f.min; arr[b + 3] = f.max; break;
      case 'biome': {
        const lay = f.layer || 'surface';
        const qy = f.dim !== 0 ? (f.dim === -1 ? 8 : 16) : lay.startsWith('y:') ? Math.floor(+lay.slice(2) / 4) : LAYER_QY[lay];
        arr[b + 1] = f.dim; arr[b + 2] = f.radius; arr[b + 3] = { any: 0, none: 1, all: 2, cover: 3 }[f.mode] ?? 0;
        arr[b + 4] = qy; arr[b + 5] = f.min ?? 0; arr[b + 6] = f.max ?? 100;
        break;
      }
      case 'struct':
        arr[b + 1] = f.st; arr[b + 2] = f.radius; arr[b + 3] = f.min ?? 1;
        arr[b + 4] = f.max === '' || f.max == null ? -1 : f.max;
        arr[b + 5] = f.st === 5 ? (f.variant || 0) : 0;
        arr[b + 6] = f.st === 5 ? ({ any: 0, only: 1, no: 2 }[f.zombie || 'any']) : 0;
        if (arr[b + 4] >= 0 && arr[b + 4] < arr[b + 3]) problems.push(`${label(f.st)}: "at most" is less than "at least".`);
        break;
      case 'cluster': arr[b + 1] = f.st; arr[b + 2] = f.radius; arr[b + 3] = f.size; arr[b + 4] = f.count; break;
      case 'stronghold': arr[b + 2] = f.radius; arr[b + 3] = f.min || 1; arr[b + 4] = -1; break;
      case 'slime': arr[b + 2] = f.radius; arr[b + 3] = f.min || 1; break;
    }
    for (const id of f.biomes || []) arr[b + 8 + (id >> 5)] |= 1 << (id & 31);
    arr[b + 7] = f.group || 0;
    if (f.type === 'struct' && f.where) {
      const w = f.where;
      let flags = 0;
      const setMask = (off, ids) => { for (const id of ids) arr[b + off + (id >> 5)] |= 1 << (id & 31); };
      if (w.biomeA) { flags |= w.biomeA.not ? 2 : 1; arr[b + 17] = Math.floor(w.biomeA.y / 4); setMask(24, w.biomeA.ids); }
      if (w.biomeB) { flags |= w.biomeB.not ? 8 : 4; arr[b + 18] = Math.floor(w.biomeB.y / 4); setMask(32, w.biomeB.ids); }
      if (w.height) { flags |= 16; arr[b + 19] = w.height[0]; arr[b + 20] = w.height[1]; }
      if (w.near) { flags |= 32; arr[b + 21] = w.near.st; arr[b + 22] = w.near.dist; }
      if (w.chests) { flags |= 64; arr[b + 23] = w.chests; }
      if (w.basement) flags |= 128;
      if (w.giant) flags |= 256;
      if (w.buried) flags |= 512;
      arr[b + 16] = flags;
    }
    n++;
  }
  arr[1] = n;
  return { arr, problems };
}
