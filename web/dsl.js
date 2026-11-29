// Seed Finder's filter language. One condition per line; all lines must match
// (use "or" inside a line for alternatives). It compiles to the same filter
// objects the visual builder uses, so the impossibility checker and the search
// treat both identically.
//
// ctx = { mc, biomeId(name) -> id|undefined, biomeKeys(dim) -> [names],
//         biomeName(id), groups: {name: test(name)} }

export const STRUCT_ALIASES = {
  village: 5, villages: 5, desert_pyramid: 1, desert_temple: 1, pyramid: 1, jungle_temple: 2, jungle_pyramid: 2,
  swamp_hut: 3, witch_hut: 3, hut: 3, igloo: 4, outpost: 10, pillager_outpost: 10, mansion: 9, woodland_mansion: 9,
  monument: 8, ocean_monument: 8, ocean_ruin: 6, ruin: 6, shipwreck: 7, buried_treasure: 14, treasure: 14,
  ruined_portal: 11, portal: 11, nether_portal: 12, ruined_portal_nether: 12, ancient_city: 13, city: 13,
  trail_ruins: 23, trial_chambers: 24, trial_chamber: 24, abandoned_camp: 25, camp: 25,
  fortress: 18, nether_fortress: 18, bastion: 19, bastion_remnant: 19, end_city: 20, end_city_ship: 100, ship: 100,
};
const STRUCT_DISPLAY = { 1: 'desert_pyramid', 2: 'jungle_temple', 3: 'swamp_hut', 4: 'igloo', 5: 'village', 6: 'ocean_ruin', 7: 'shipwreck',
  8: 'monument', 9: 'mansion', 10: 'outpost', 11: 'ruined_portal', 12: 'nether_portal', 13: 'ancient_city', 14: 'buried_treasure',
  18: 'fortress', 19: 'bastion', 20: 'end_city', 23: 'trail_ruins', 24: 'trial_chambers', 25: 'abandoned_camp', 100: 'end_city_ship' };
const VILLAGE_KINDS = { plains: 1, desert: 2, savanna: 35, taiga: 5, snowy: 12 };
const WORLD_TYPES = { default: 0, normal: 0, large: 1, large_biomes: 1, amplified: 2, flat: 3, superflat: 3, single: 4, single_biome: 4 };
const MAX_CHESTS = { 1: 4, 2: 2, 4: 1, 7: 1, 10: 1, 11: 1, 14: 1 };

// Named heights. "lava level" is where underground lava lakes sit.
export function yKeywords(mc) {
  const modern = mc >= 22; // 1.18+
  return {
    'lava level': modern ? -54 : 10, 'sea level': 63, 'deepslate': 0,
    'bedrock': modern ? -64 : 0, 'build limit': modern ? 319 : 255, 'world bottom': modern ? -64 : 0,
  };
}
const Y_WORD = '(-?\\d+|lava level|sea level|deepslate|bedrock|build limit|world bottom)';

const ex = (code, desc) => [code, desc];
export const REFERENCE = [
  ['How it works', [
    ex('village within 300', 'One condition per line. Every line must match.'),
    ex('# notes start with #', 'Comments are ignored.'),
    ex('village within 300 or outpost within 300', '"or" on one line: at least one of them must match.'),
  ]],
  ['World', [
    ex('version 26.3', 'Version, as in the menu (26.3, 26.2, 1.21.9, 1.20, 1.16 …).'),
    ex('world amplified', 'World type: default, large_biomes, amplified, superflat, single desert …'),
    ex('center spawn', 'Measure distances from spawn (default). Also: center 0,0 or center 500, -1200'),
  ]],
  ['Spawn', [
    ex('spawn in cherry_grove, meadow', 'Spawn biome is any of these.'),
    ex('spawn not in @oceans', 'Spawn biome is none of these.'),
    ex('spawn in swamp size 500', 'The spawn biome covers ≥90% of a 500-block radius (add 100% for all of it).'),
    ex('spawn within 100', 'Spawn at most 100 blocks from 0,0 (spawn distance 50..200 for a range).'),
    ex('spawn height 100..320', 'Approximate ground height at spawn.'),
  ]],
  ['Biomes around the center', [
    ex('biome jungle within 300', 'Any of the listed biomes within 300 blocks.'),
    ex('biome none @oceans within 500', 'None of them within 500 blocks.'),
    ex('biome all cherry_grove, meadow within 600', 'Every one of them within 600 blocks.'),
    ex('biome @forests covers 40%..100% within 400', 'They cover 40–100% of the area.'),
    ex('cave biome lush_caves within 100', 'Underground at y≈0. deep biome … checks y≈-40.'),
    ex('biome dripstone_caves at lava level within 200', 'Any height: at y -30, at lava level, at sea level …'),
    ex('nether biome crimson_forest within 100', 'Nether (measured from spawn ÷ 8). end biome … for the End.'),
  ]],
  ['Structures: how many', [
    ex('village >= 2 within 600', 'Counts: >= <= = > <   (village = 0 within 200 means none).'),
    ex('village(desert) within 500', 'Village type: plains, desert, savanna, taiga, snowy.'),
    ex('zombie village within 800', 'Zombie villages only. normal village … excludes them.'),
    ex('end_city_ship within 1500', 'End City with an elytra ship (End, from 0,0).'),
    ex('fortress within 100', 'Nether structures measure from spawn ÷ 8.'),
  ]],
  ['Structures: where they are', [
    ex('desert_pyramid within 1500 where biome is desert', 'Biome at the structure. Also: biome is not …'),
    ex('village within 800 where biome at lava level is dripstone_caves', 'Biome at any height under/at the structure (at y -40, at lava level …).'),
    ex('village within 800 where height >= 100', 'Ground height at the structure (also height 60..80, height <= sea level).'),
    ex('village within 500 where near outpost within 150', 'Another structure close to this one.'),
    ex('igloo within 1000 where with basement', 'Variants: with basement (igloo), giant / buried (ruined portal).'),
    ex('shipwreck within 300 where chests >= 1', 'Guaranteed loot chests in this structure.'),
    ex('ruined_portal within 300 where giant and biome is desert', 'Combine conditions with "and".'),
  ]],
  ['Groups, chests, strongholds, slime', [
    ex('swamp_hut cluster 3 within 150 near 2000', '3 huts all within 150 blocks of each other, within 2000.'),
    ex('chests >= 3 within 250', '3+ guaranteed chests together (within 16 blocks) near the center.'),
    ex('chests >= 4 within 300 cluster 64', 'Count chests within 64 blocks of each other.'),
    ex('stronghold >= 1 within 1800', 'Strongholds.'),
    ex('slime >= 4 within 64', 'Slime chunks.'),
  ]],
  ['Recipes', [
    ex('desert_pyramid within 1500 where biome is desert and height <= sea level', 'A desert temple in a desert, sitting low.'),
    ex('desert_pyramid within 1500 where biome is desert and biome at lava level is dripstone_caves', 'A desert temple with dripstone caves at lava level below it.'),
    ex('spawn in plains, meadow\nvillage within 150\nruined_portal within 150 where biome is not @oceans\nfortress within 100\nbastion within 100', 'Speedrun spawn.'),
    ex('spawn in mushroom_fields size 300', 'Spawn on a big mushroom island.'),
    ex('biome @oceans covers 90%..100% within 600\nspawn in beach, @forests', 'Survival island.'),
    ex('village(snowy) within 400 where near igloo within 300', 'Snowy village with an igloo next door.'),
    ex('ancient_city within 400 where biome is deep_dark', 'Ancient city close to spawn.'),
  ]],
];

export const STARTER = `# Seed Finder code: one condition per line, all must match.
# Open the reference below for everything you can write.
center spawn
spawn in plains, meadow, @forests
village >= 1 within 300
chests >= 3 within 250
biome none @oceans within 200
`;

const NUM = /^-?\d+$/;

export function parse(text, ctx) {
  const filters = [], errors = [], settings = {};
  let group = 0;
  text.split(/\r?\n/).forEach((raw, li) => {
    const line = raw.replace(/#.*/, '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!line) return;
    const fail = (msg) => errors.push({ line: li + 1, msg });
    const parts = line.split(/ or /).map((p) => p.trim()).filter(Boolean);
    try {
      if (parts.length === 1) {
        const f = parseLine(parts[0], ctx, settings);
        if (f) { f.line = li + 1; filters.push(f); }
      } else {
        group++;
        for (const p of parts) {
          const f = parseLine(p, ctx, settings);
          if (!f) throw new Error('"or" only works between conditions, not with version/world/center lines.');
          f.line = li + 1; f.group = group; filters.push(f);
        }
      }
    } catch (e) { fail(e.message); }
  });
  return { filters, errors, settings };
}

function biomeList(str, ctx, dim) {
  const ids = [];
  for (let tok of str.split(',').map((t) => t.trim()).filter(Boolean)) {
    tok = tok.replace(/\s+/g, '_');
    if (tok.startsWith('@')) {
      const g = ctx.groups[tok.slice(1)];
      if (!g) throw new Error(`Unknown group "${tok}". Groups: ${Object.keys(ctx.groups).map((k) => '@' + k).join(', ')}`);
      ctx.biomeKeys(dim).filter(g).forEach((k) => ids.push(ctx.biomeId(k)));
    } else if (tok.includes('*')) {
      const re = new RegExp('^' + tok.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      const m = ctx.biomeKeys(dim).filter((k) => re.test(k));
      if (!m.length) throw new Error(`"${tok}" doesn't match any biome in this version.`);
      m.forEach((k) => ids.push(ctx.biomeId(k)));
    } else {
      const id = ctx.biomeId(tok);
      if (id === undefined) throw new Error(`Unknown biome "${tok}"${suggest(tok, ctx.biomeKeys(dim))}.`);
      ids.push(id);
    }
  }
  if (!ids.length) throw new Error('No biomes listed.');
  return [...new Set(ids)];
}

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

function suggest(tok, keys) {
  let close = keys.filter((k) => k.includes(tok) || tok.includes(k));
  if (!close.length) close = keys.map((k) => [k, editDistance(tok, k)]).filter(([, d]) => d <= Math.max(2, tok.length / 4)).sort((a, b) => a[1] - b[1]).map(([k]) => k);
  close = close.slice(0, 3);
  return close.length ? ` (did you mean ${close.join(', ')}?)` : '';
}

function yValue(str, ctx) {
  const kw = yKeywords(ctx.mc ?? 99);
  if (str in kw) return kw[str];
  if (NUM.test(str)) return parseInt(str, 10);
  throw new Error(`"${str}" isn't a height. Use a number or: ${Object.keys(kw).join(', ')}.`);
}

function structId(name) {
  const st = STRUCT_ALIASES[name];
  if (st === undefined) throw new Error(`Unknown structure "${name}"${suggest(name, Object.keys(STRUCT_ALIASES))}.`);
  return st;
}

// "biome [at y Y | at lava level …] is|in|is not|not in LIST" or "cave/deep biome …"
function parseBiomePred(p, ctx) {
  const m = p.match(new RegExp(`^(?:(cave|deep) )?biome(?: at (?:y )?${Y_WORD})? (is not|not in|not|is|in) (.+)$`));
  if (!m) return null;
  const y = m[1] === 'cave' ? 0 : m[1] === 'deep' ? -40 : m[2] !== undefined ? yValue(m[2], ctx) : 63;
  return { ids: biomeList(m[4], ctx, 0), y, not: m[3].startsWith('not') || m[3] === 'is not' };
}

function parseWhere(text, st, ctx) {
  const w = {};
  const biomes = [];
  for (const p of text.split(/ and /).map((x) => x.trim())) {
    let m;
    const bp = parseBiomePred(p, ctx);
    if (bp) { biomes.push(bp); continue; }
    if ((m = p.match(new RegExp(`^height (>=|<=|>|<|=) ?${Y_WORD}$`)))) {
      const v = yValue(m[2], ctx);
      const [lo, hi] = { '>=': [v, 9999], '>': [v + 1, 9999], '<=': [-9999, v], '<': [-9999, v - 1], '=': [v, v] }[m[1]];
      w.height = [lo, hi]; continue;
    }
    if ((m = p.match(new RegExp(`^height ${Y_WORD} ?\\.\\. ?${Y_WORD}$`)))) { w.height = [yValue(m[1], ctx), yValue(m[2], ctx)]; continue; }
    if ((m = p.match(/^near ([a-z_]+)(?: within (\d+))?$/))) { w.near = { st: structId(m[1]), dist: m[2] ? +m[2] : 200 }; continue; }
    if ((m = p.match(/^chests? (>=|>|=) ?(\d+)$/))) {
      const n = +m[2] + (m[1] === '>' ? 1 : 0);
      if (!MAX_CHESTS[st]) throw new Error(`${STRUCT_DISPLAY[st]} has no guaranteed chests. Structures with them: desert_pyramid (4), jungle_temple (2), igloo with basement, shipwreck, outpost, ruined_portal, buried_treasure (1).`);
      w.chests = n; continue;
    }
    if (p === 'with basement' || p === 'basement') { if (st !== 4) throw new Error('"with basement" is for igloos.'); w.basement = true; continue; }
    if (p === 'giant') { if (st !== 11 && st !== 12) throw new Error('"giant" is for ruined portals.'); w.giant = true; continue; }
    if (p === 'buried' || p === 'underground') { if (st !== 11 && st !== 12) throw new Error('"buried" is for ruined portals.'); w.buried = true; continue; }
    if (p === 'with ship') { if (st !== 20 && st !== 100) throw new Error('"with ship" is for End Cities.'); w.ship = true; continue; }
    throw new Error(`I don't understand the condition "${p}". See "Structures: where they are" in the reference.`);
  }
  if (biomes.length > 2) throw new Error('At most two biome conditions per structure.');
  if (biomes[0]) w.biomeA = biomes[0];
  if (biomes[1]) w.biomeB = biomes[1];
  return w;
}

function parseLine(line, ctx, settings) {
  let m;
  // --- setup
  if ((m = line.match(/^version (\S+)$/))) { settings.version = m[1]; return null; }
  if ((m = line.match(/^world (\w+)(?: (.+))?$/))) {
    const wt = WORLD_TYPES[m[1]];
    if (wt === undefined) throw new Error(`Unknown world type "${m[1]}". Use default, large_biomes, amplified, superflat or single <biome>.`);
    settings.worldType = wt;
    if (wt === 4) {
      if (!m[2]) throw new Error('Single biome needs a biome, e.g. "world single desert".');
      settings.singleBiome = biomeList(m[2], ctx, 0)[0];
    }
    return null;
  }
  if ((m = line.match(/^center (.+)$/))) {
    const v = m[1].trim();
    if (v === 'spawn') settings.center = { mode: 1 };
    else if (v === '0,0' || v === '0, 0' || v === 'origin') settings.center = { mode: 0 };
    else if ((m = v.match(/^(-?\d+)\s*,?\s*(-?\d+)$/))) settings.center = { mode: 2, x: +m[1], z: +m[2] };
    else throw new Error('Use "center spawn", "center 0,0" or "center X, Z".');
    return null;
  }

  // --- spawn
  if ((m = line.match(/^spawn (not in|in) (.+?)(?: size (\d+)(?: (\d+)%)?)?$/))) {
    const exclude = m[1] === 'not in';
    return { type: 'spawnBiome', exclude, biomes: biomeList(m[2], ctx, 0), size: m[3] ? +m[3] : 0, sizePct: m[4] ? +m[4] : 90 };
  }
  if ((m = line.match(/^spawn within (\d+)(?: of 0,? ?0)?$/))) return { type: 'spawnDist', min: 0, max: +m[1] };
  if ((m = line.match(/^spawn distance (\d+)\s*\.\.\s*(\d+)$/))) return { type: 'spawnDist', min: +m[1], max: +m[2] };
  if ((m = line.match(new RegExp(`^spawn height ${Y_WORD} ?\\.\\. ?${Y_WORD}$`)))) return { type: 'spawnHeight', min: yValue(m[1], ctx), max: yValue(m[2], ctx) };
  if (line.startsWith('spawn')) throw new Error('Spawn lines: spawn in …, spawn not in …, spawn within N, spawn distance A..B, spawn height A..B');

  // --- biomes
  if ((m = line.match(/^(?:(cave|deep|nether|end) )?biome (.+)$/))) {
    const where = m[1] || 'surface';
    const dim = where === 'nether' ? -1 : where === 'end' ? 1 : 0;
    let layer = where === 'cave' ? 'caves' : where === 'deep' ? 'deep' : 'surface';
    let rest = m[2];
    const w = rest.match(/^(.*) within (\d+)$/);
    if (!w) throw new Error('Biome lines need "within <blocks>" at the end.');
    rest = w[1]; const radius = +w[2];
    const at = rest.match(new RegExp(`^(.*) at (?:y )?${Y_WORD}$`));
    if (at) {
      if (dim !== 0) throw new Error('"at y" is for the Overworld.');
      layer = 'y:' + yValue(at[2], ctx); rest = at[1];
    }
    let mode = 'any', min = 0, max = 100;
    if ((m = rest.match(/^(none|no|all|any) (.+)$/))) { mode = m[1] === 'no' ? 'none' : m[1]; rest = m[2]; }
    if ((m = rest.match(/^(.+) covers (\d+)%(?:\s*\.\.\s*(\d+)%)?$/))) { mode = 'cover'; rest = m[1]; min = +m[2]; max = m[3] ? +m[3] : 100; }
    return { type: 'biome', dim, layer, mode, biomes: biomeList(rest, ctx, dim), radius, min, max };
  }

  // --- chests
  if ((m = line.match(/^chests? (>=|>|=) ?(\d+) within (\d+)(?: cluster (\d+))?$/))) {
    const n = +m[2] + (m[1] === '>' ? 1 : 0);
    return { type: 'chests', min: n, radius: +m[3], size: m[4] ? +m[4] : 16 };
  }
  if (line.startsWith('chest')) throw new Error('Chest lines: chests >= 3 within 200  (optional: cluster 32)');

  // --- strongholds / slime
  if ((m = line.match(/^strongholds? (?:(>=|>|=) ?(\d+) )?within (\d+)$/))) {
    const n = m[2] ? +m[2] + (m[1] === '>' ? 1 : 0) : 1;
    return { type: 'stronghold', min: n, radius: +m[3] };
  }
  if ((m = line.match(/^slime(?: chunks?)? (?:(>=|>|=) ?(\d+) )?within (\d+)$/))) {
    const n = m[2] ? +m[2] + (m[1] === '>' ? 1 : 0) : 1;
    return { type: 'slime', min: n, radius: +m[3] };
  }

  // --- structures
  if ((m = line.match(/^([a-z_]+) cluster (\d+) within (\d+)(?: near (\d+))?$/))) {
    const st = structId(m[1]);
    if (st === 100) throw new Error('Clusters work with regular structures, not "end_city_ship".');
    return { type: 'cluster', st, count: +m[2], size: +m[3], radius: m[4] ? +m[4] : 2000 };
  }
  if ((m = line.match(/^(zombie |normal )?([a-z_]+)(?:\((\w+)\))? (?:(>=|<=|=|>|<) ?(\d+) )?within (\d+)(?: where (.+))?$/))) {
    let st = structId(m[2]);
    const op = m[4] || '>=', n = m[5] ? +m[5] : 1;
    let min = 1, max = '';
    if (op === '>=') min = n; else if (op === '>') min = n + 1;
    else if (op === '=') { min = n; max = n; }
    else if (op === '<=') { min = 0; max = n; }
    else if (op === '<') { min = 0; max = Math.max(0, n - 1); }
    const f = { type: 'struct', st, radius: +m[6], min, max, variant: 0, zombie: 'any' };
    if (m[3]) {
      if (st !== 5) throw new Error('Only villages have a type, e.g. village(desert).');
      const v = VILLAGE_KINDS[m[3]];
      if (v === undefined) throw new Error(`Village types: ${Object.keys(VILLAGE_KINDS).join(', ')}.`);
      f.variant = v;
    }
    if (m[1]) {
      if (st !== 5) throw new Error('"zombie"/"normal" only applies to villages.');
      f.zombie = m[1].trim() === 'zombie' ? 'only' : 'no';
    }
    if (m[7]) {
      const w = parseWhere(m[7], st, ctx);
      if (w.ship) { f.st = 100; delete w.ship; }
      if (Object.keys(w).length) f.where = w;
    }
    return f;
  }
  const first = line.split(' ')[0];
  if (STRUCT_ALIASES[first] !== undefined) throw new Error(`Structure lines look like "${first} within 300" (optionally "where …"). See the reference.`);
  throw new Error(`I don't understand this line${suggest(first, [...Object.keys(STRUCT_ALIASES), 'spawn', 'biome', 'cave', 'deep', 'nether', 'end', 'chests', 'stronghold', 'slime', 'version', 'world', 'center'])}. See the reference for examples.`);
}

// Builder filters -> code (so switching to Code keeps your work)
export function toCode(filters, settings, ctx) {
  const out = ['# Generated from the visual builder. Edit freely; it updates as you type.'];
  if (settings.center === 0) out.push('center 0,0');
  else if (settings.center === 2) out.push(`center ${settings.cx}, ${settings.cz}`);
  else out.push('center spawn');
  const names = (ids) => ids.map(ctx.biomeName).join(', ');
  const sname = (st) => STRUCT_DISPLAY[st] ?? String(st);
  const lineOf = (f) => {
    switch (f.type) {
      case 'spawnBiome':
        return `spawn ${f.exclude ? 'not in' : 'in'} ${names(f.biomes)}${f.size > 0 && !f.exclude ? ` size ${f.size}${f.sizePct && f.sizePct !== 90 ? ` ${f.sizePct}%` : ''}` : ''}`;
      case 'spawnDist': return f.min ? `spawn distance ${f.min}..${f.max}` : `spawn within ${f.max}`;
      case 'spawnHeight': return `spawn height ${f.min}..${f.max}`;
      case 'biome': {
        const lay = f.layer || 'surface';
        const pre = f.dim === -1 ? 'nether ' : f.dim === 1 ? 'end ' : lay === 'caves' ? 'cave ' : lay === 'deep' ? 'deep ' : '';
        const at = lay.startsWith('y:') ? ` at y ${lay.slice(2)}` : '';
        const body = f.mode === 'cover' ? `${names(f.biomes)} covers ${f.min}%..${f.max}%` : `${f.mode === 'any' ? '' : f.mode + ' '}${names(f.biomes)}`;
        return `${pre}biome ${body}${at} within ${f.radius}`;
      }
      case 'struct': {
        let s = sname(f.st);
        if (f.st === 5 && f.variant) s += `(${Object.entries(VILLAGE_KINDS).find(([, v]) => v === f.variant)?.[0]})`;
        if (f.st === 5 && f.zombie === 'only') s = 'zombie ' + s;
        if (f.st === 5 && f.zombie === 'no') s = 'normal ' + s;
        const max = f.max === '' || f.max == null ? null : f.max;
        let count = '';
        if (max !== null && max === f.min) count = `= ${max} `;
        else if (max !== null && !f.min) count = `<= ${max} `;
        else if ((f.min ?? 1) !== 1) count = `>= ${f.min} `;
        return `${s} ${count}within ${f.radius}${whereText(f.where, names)}`;
      }
      case 'cluster': return `${sname(f.st)} cluster ${f.count} within ${f.size} near ${f.radius}`;
      case 'stronghold': return `stronghold >= ${f.min || 1} within ${f.radius}`;
      case 'slime': return `slime >= ${f.min || 1} within ${f.radius}`;
      case 'chests': return `chests >= ${f.min} within ${f.radius}${f.size !== 16 ? ` cluster ${f.size}` : ''}`;
    }
    return '';
  };
  const done = new Set();
  filters.forEach((f, i) => {
    if (done.has(i)) return;
    if (f.group) {
      const members = filters.map((g, j) => [g, j]).filter(([g]) => g.group === f.group);
      members.forEach(([, j]) => done.add(j));
      out.push(members.map(([g]) => lineOf(g)).join(' or '));
    } else out.push(lineOf(f));
    // a struct with both "at least" and "at most" (different) needs a second line
    if (f.type === 'struct' && f.max !== '' && f.max != null && f.min && f.max !== f.min && !f.group)
      out.push(`${sname(f.st)} <= ${f.max} within ${f.radius}`);
  });
  return out.join('\n') + '\n';
}

export function whereText(w, names) {
  if (!w) return '';
  const parts = [];
  const bp = (b) => `biome${b.y === 63 ? '' : ` at y ${b.y}`} ${b.not ? 'is not' : 'is'} ${names(b.ids)}`;
  if (w.biomeA) parts.push(bp(w.biomeA));
  if (w.biomeB) parts.push(bp(w.biomeB));
  if (w.height) parts.push(w.height[0] <= -9999 ? `height <= ${w.height[1]}` : w.height[1] >= 9999 ? `height >= ${w.height[0]}` : `height ${w.height[0]}..${w.height[1]}`);
  if (w.near) parts.push(`near ${STRUCT_DISPLAY[w.near.st] ?? w.near.st} within ${w.near.dist}`);
  if (w.chests) parts.push(`chests >= ${w.chests}`);
  if (w.basement) parts.push('with basement');
  if (w.giant) parts.push('giant');
  if (w.buried) parts.push('buried');
  return parts.length ? ' where ' + parts.join(' and ') : '';
}
