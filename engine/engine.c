// Seed Finder engine: thin WebAssembly-facing wrapper around cubiomes.
// Every exported function works on a single global world state (one wasm
// instance per Web Worker, so there is no sharing between threads).

#include "../cubiomes/generator.h"
#include "../cubiomes/finders.h"
#include "../cubiomes/util.h"
#include <stdlib.h>
#include <string.h>

#define EXPORT(name) __attribute__((export_name(#name)))

// ---------------------------------------------------------------------------
// World state
// ---------------------------------------------------------------------------

static int g_mc = MC_NEWEST;
static uint32_t g_flags = 0;
static uint64_t g_seed = 0;
static Generator gO, gN, gE;
static int seededO, seededN, seededE, seededSN;
static SurfaceNoise snEnd;

static int *cache = NULL;
static size_t cacheLen = 0;

static int *ensure_cache(size_t n)
{
    if (n > cacheLen)
    {
        free(cache);
        cache = (int *) malloc(n * sizeof(int));
        cacheLen = cache ? n : 0;
    }
    return cache;
}

static Generator *gen_for(int dim)
{
    if (dim == DIM_NETHER)
    {
        if (!seededN) { applySeed(&gN, DIM_NETHER, g_seed); seededN = 1; }
        return &gN;
    }
    if (dim == DIM_END)
    {
        if (!seededE) { applySeed(&gE, DIM_END, g_seed); seededE = 1; }
        return &gE;
    }
    if (!seededO) { applySeed(&gO, DIM_OVERWORLD, g_seed); seededO = 1; }
    return &gO;
}

static void set_seed(uint64_t seed)
{
    g_seed = seed;
    seededO = seededN = seededE = seededSN = 0;
}

// World types (Java "World Type" button)
enum { WT_DEFAULT = 0, WT_LARGE = 1, WT_AMPLIFIED = 2, WT_FLAT = 3, WT_SINGLE = 4 };
static int g_wt = WT_DEFAULT;

// Superflat ("Classic Flat" preset) only generates villages and strongholds.
static int sf_struct_config(int st, int mc, StructureConfig *sc)
{
    if (!getStructureConfig(st, mc, sc)) return 0;
    if (g_wt == WT_FLAT && sc->dim == DIM_OVERWORLD && st != Village) return 0;
    return 1;
}
#define getStructureConfig sf_struct_config

// Flat worlds (1.19.3+) place strongholds with seed 0, so they are the same in
// every superflat world (ChunkGeneratorStructureState.createForFlat).
static uint64_t stronghold_seed(void) { return (g_wt == WT_FLAT && g_mc >= MC_1_19_4) ? 0 : g_seed; }

// worldType: WT_*; fixedBiome: biome id for WT_SINGLE (ignored otherwise)
EXPORT(eng_setup) void eng_setup(int mc, int worldType, int fixedBiome)
{
    g_mc = mc;
    g_wt = worldType;
    g_flags = worldType == WT_LARGE ? LARGE_BIOMES : 0;
    g_sf_amplified = worldType == WT_AMPLIFIED;
    g_sf_fixed_biome = worldType == WT_FLAT ? plains : worldType == WT_SINGLE ? fixedBiome : -1;
    setupGenerator(&gO, mc, g_flags);
    setupGenerator(&gN, mc, g_flags);
    setupGenerator(&gE, mc, g_flags);
    set_seed(g_seed);
}

EXPORT(eng_seed) void eng_seed(uint64_t seed) { set_seed(seed); }

// ---------------------------------------------------------------------------
// Metadata helpers for the UI
// ---------------------------------------------------------------------------

EXPORT(eng_newest) int eng_newest(void) { return MC_NEWEST; }
EXPORT(eng_mc_name) const char *eng_mc_name(int mc) { return mc2str(mc); }
EXPORT(eng_biome_name) const char *eng_biome_name(int id) { return biome2str(g_mc, id); }
EXPORT(eng_struct_name) const char *eng_struct_name(int st) { return struct2str(st); }

// 0 = overworld, -1 nether, 1 end, 99 = does not exist in this version
EXPORT(eng_biome_dim) int eng_biome_dim(int id)
{
    if (id < 0 || id > 255) return 99;
    if (!biome2str(g_mc, id)) return 99;
    int d = getDimension(id);
    if (d == DIM_OVERWORLD) return isOverworld(g_mc, id) ? 0 : 99;
    if (d == DIM_NETHER) return g_mc >= MC_1_16_1 ? -1 : 99;
    if (d == DIM_END) return g_mc >= MC_1_9 ? 1 : 99;
    return 99;
}

// returns dimension of the structure, or 99 if unavailable in this version
EXPORT(eng_struct_dim) int eng_struct_dim(int st)
{
    StructureConfig sc;
    if (!getStructureConfig(st, g_mc, &sc)) return 99;
    return sc.dim;
}

static unsigned char colors[256][3];
static int colorsInit = 0;
EXPORT(eng_colors) unsigned char *eng_colors(void)
{
    if (!colorsInit) { initBiomeColors(colors); colorsInit = 1; }
    return &colors[0][0];
}

// ---------------------------------------------------------------------------
// Map generation
// ---------------------------------------------------------------------------

static int surface_y(int scale) { return scale == 1 ? 63 : 15; }

// Generates w*h biome ids for cells at 'scale' starting at cell (x,z).
// Returns a pointer to the ids, or NULL on failure.
EXPORT(eng_map) int *eng_map(int dim, int scale, int x, int z, int w, int h)
{
    Generator *g = gen_for(dim);
    Range r = { scale, x, z, w, h, surface_y(scale), 1 };
    size_t n = getMinCacheSize(g, scale, w, 1, h);
    int *buf = ensure_cache(n);
    if (!buf) return NULL;
    if (genBiomes(g, buf, r)) return NULL;
    return buf;
}

EXPORT(eng_biome_at) int eng_biome_at(int dim, int x, int z)
{
    Generator *g = gen_for(dim);
    return getBiomeAt(g, 4, x >> 2, 15, z >> 2);
}

// ---------------------------------------------------------------------------
// Spawn, structures, strongholds
// ---------------------------------------------------------------------------

static int outbuf[4096 * 3];
EXPORT(eng_out) int *eng_out(void) { return outbuf; }

static Pos spawnPos;
static int spawnValid = 0;
static uint64_t spawnSeed = 0;

static Pos spawn_cached(void)
{
    if (!spawnValid || spawnSeed != g_seed || !seededO)
    {
        // superflat worlds always spawn at 0,0 (verified on the official server)
        if (g_wt == WT_FLAT) { spawnPos.x = 0; spawnPos.z = 0; }
        else spawnPos = getSpawn(gen_for(DIM_OVERWORLD));
        spawnSeed = g_seed;
        spawnValid = 1;
    }
    return spawnPos;
}

EXPORT(eng_spawn) int *eng_spawn(void)
{
    Pos p = spawn_cached();
    outbuf[0] = p.x; outbuf[1] = p.z;
    return outbuf;
}

#define ST_END_CITY_SHIP 100

static int end_city_has_ship(int bx, int bz)
{
    static Piece pieces[END_CITY_PIECES_MAX];
    int n = getEndCityPieces(pieces, g_seed, bx >> 4, bz >> 4);
    for (int i = 0; i < n; i++)
        if (pieces[i].type == END_SHIP) return 1;
    return 0;
}

// Viability check. Returns 0 if the structure doesn't generate, otherwise a
// non-zero value; for villages that value is the village biome variant.
// 'flags' is passed through (villages: required biome variant, 0 = any).
static int viable_ex(int st, StructureConfig *sc, int x, int z, uint32_t flags)
{
    Generator *g = gen_for(sc->dim);
    int v = isViableStructurePos(st, g, x, z, flags);
    if (!v) return 0;
    if (sc->dim == DIM_OVERWORLD && g_mc >= MC_1_18)
        if (!isViableStructureTerrain(st, g, x, z)) return 0;
    if (st == End_City)
    {
        if (!seededSN) { initSurfaceNoise(&snEnd, DIM_END, g_seed); seededSN = 1; }
        if (!isViableEndCityTerrain(g, &snEnd, x, z)) return 0;
    }
    return v;
}

static int viable(int st, StructureConfig *sc, int x, int z) { return viable_ex(st, sc, x, z, 0); }

static int village_abandoned(int x, int z, int biome)
{
    StructureVariant sv;
    getVariant(&sv, Village, g_mc, g_seed, x, z, biome);
    return sv.abandoned;
}

// Lists viable structures inside the block rectangle. Results in outbuf as
// (x, z, extra) triples. extra: End City -> 1 if it has a ship;
// Village -> biome variant | (abandoned << 16).
EXPORT(eng_structs) int eng_structs(int st, int x0, int z0, int x1, int z1, int max)
{
    StructureConfig sc;
    if (!getStructureConfig(st, g_mc, &sc)) return 0;
    if (max > 4096) max = 4096;
    int reg = sc.regionSize * 16;
    int rx0 = floordiv(x0, reg) - 1, rx1 = floordiv(x1, reg);
    int rz0 = floordiv(z0, reg) - 1, rz1 = floordiv(z1, reg);
    int n = 0;
    for (int rz = rz0; rz <= rz1; rz++)
    for (int rx = rx0; rx <= rx1; rx++)
    {
        Pos p;
        if (!getStructurePos(st, g_mc, g_seed, rx, rz, &p)) continue;
        if (p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1) continue;
        int v = viable(st, &sc, p.x, p.z);
        if (!v) continue;
        int extra = 0;
        if (st == End_City) extra = end_city_has_ship(p.x, p.z);
        if (st == Village && g_mc >= MC_1_14) extra = v | (village_abandoned(p.x, p.z, v) << 16);
        outbuf[n*3+0] = p.x;
        outbuf[n*3+1] = p.z;
        outbuf[n*3+2] = extra;
        if (++n >= max) return n;
    }
    return n;
}

EXPORT(eng_strongholds) int eng_strongholds(int count)
{
    if (g_mc < MC_1_0 || count <= 0) return 0;
    if (count > 128) count = 128;
    StrongholdIter sh;
    initFirstStronghold(&sh, g_mc, stronghold_seed());
    Generator *g = gen_for(DIM_OVERWORLD);
    int n = 0;
    while (n < count)
    {
        int more = nextStronghold(&sh, g);
        outbuf[n*3+0] = sh.pos.x;
        outbuf[n*3+1] = sh.pos.z;
        outbuf[n*3+2] = 0;
        n++;
        if (more <= 0) break;
    }
    return n;
}

// Slime chunks in a chunk rectangle -> outbuf (cx, cz) pairs.
EXPORT(eng_slime) int eng_slime(int cx0, int cz0, int w, int h)
{
    int n = 0;
    for (int j = 0; j < h; j++)
    for (int i = 0; i < w && n < 4096; i++)
        if (isSlimeChunk(g_seed, cx0 + i, cz0 + j)) { outbuf[n*2] = cx0 + i; outbuf[n*2+1] = cz0 + j; n++; }
    return n;
}

EXPORT(eng_spawn_height) int eng_spawn_height(void)
{
    static SurfaceNoise sn;
    Pos sp = spawn_cached();
    Generator *g = gen_for(DIM_OVERWORLD);
    initSurfaceNoise(&sn, DIM_OVERWORLD, g_seed);
    float y = 0; int id;
    if (mapApproxHeight(&y, &id, g, &sn, sp.x >> 2, sp.z >> 2, 1, 1)) return -9999;
    return (int) y;
}

// ---------------------------------------------------------------------------
// Seed search
// ---------------------------------------------------------------------------
//
// Header (4 ints): [0] centre mode (0 = 0,0  1 = spawn  2 = custom)
//                  [1] filter count  [2] custom X  [3] custom Z
// Then fixed 16-int records: [0] type  [1..7] params  [8..15] biome bitmask
//
//  1 SPAWN_BIOME   p1 = exclude
//  2 BIOME         p1 = dim, p2 = radius, p3 = mode (0 any, 1 none, 2 all, 3 coverage %)
//                  p4 = quart-y layer, p5 = min %, p6 = max %
//  3 STRUCT        p1 = type, p2 = radius, p3 = min count, p4 = max count (-1 none)
//                  p5 = village variant biome (0 any), p6 = flags (1 zombie only, 2 no zombie)
//  4 STRONGHOLD    p2 = radius, p3 = min, p4 = max (-1 none)
//  5 SLIME         p2 = radius, p3 = min count
//  6 CLUSTER       p1 = type, p2 = search radius, p3 = cluster size (blocks), p4 = count
//  7 SPAWN_DIST    p2 = max distance from 0,0, p3 = min distance
//  8 SPAWN_HEIGHT  p2 = min y, p3 = max y (approximate surface)
//  9 CHESTS        p2 = radius, p3 = min chests, p4 = cluster size (blocks)
//  (1 SPAWN_BIOME also: p2 = biome size radius (0 = off), p3 = min % covered)
//
//  Every record: [7] = "or" group (0 = must match; records sharing a group id
//  pass if any one of them does).
//  3 STRUCT "where" conditions, checked at each structure:
//   [16] flags: 1 biome A in / 2 biome A not in / 4 biome B in / 8 biome B not in,
//               16 surface height in [19..20], 32 another structure [21] within [22],
//               64 >= [23] guaranteed chests, 128 igloo basement,
//               256 giant ruined portal, 512 buried/underground ruined portal
//   [17] quart-y for biome A, [18] quart-y for biome B
//   [24..31] biome mask A, [32..39] biome mask B

enum { F_SPAWN_BIOME = 1, F_BIOME = 2, F_STRUCT = 3, F_STRONGHOLD = 4, F_SLIME = 5,
       F_CLUSTER = 6, F_SPAWN_DIST = 7, F_SPAWN_HEIGHT = 8, F_CHESTS = 9 };
#define FHDR 4
#define FREC 40
#define FMAX 32

static int32_t filters[FHDR + FREC * FMAX];
EXPORT(eng_filters) int32_t *eng_filters(void) { return filters; }

static inline int mask_has(const int32_t *m, int id)
{
    if (id < 0 || id > 255) return 0;
    return (((uint32_t) m[id >> 5]) >> (id & 31)) & 1;
}

static inline long long d2(long long dx, long long dz) { return dx * dx + dz * dz; }

// mode 0: any present, 1: none present, 2: all present, 3: coverage in [lo,hi] %
static int biome_check_lim(int dim, int cx, int cz, int R, const int32_t *mask,
                       int mode, int qy, int lo, int hi, int limit)
{
    Generator *g = gen_for(dim);
    int s = 4;
    while ((2 * R) / s > limit && s < 256) s *= 4;
    int x0 = floordiv(cx - R, s), z0 = floordiv(cz - R, s);
    int x1 = floordiv(cx + R, s), z1 = floordiv(cz + R, s);
    int w = x1 - x0 + 1, h = z1 - z0 + 1;
    Range r = { s, x0, z0, w, h, qy, 1 };
    int *buf = ensure_cache(getMinCacheSize(g, s, w, 1, h));
    if (!buf) return 0;
    // only "is it one of these biomes?" matters here: let cubiomes skip most
    // of the work for points whose climate rules the targets out (exact)
    if (dim == DIM_OVERWORLD) sf_biome_prune_setup(g_mc, (const uint32_t *) mask);
    int err = genBiomes(g, buf, r);
    g_sf_prune_on = 0;
    if (err) return 0;
    long long R2 = (long long) R * R;
    long long slack = mode == 3 ? 0 : (long long) s * s; // presence: cells touching the circle
    uint32_t want[8], got[8] = {0};
    for (int k = 0; k < 8; k++) want[k] = (uint32_t) mask[k];
    int total = 0, hit = 0;
    for (int j = 0; j < h; j++)
    for (int i = 0; i < w; i++)
    {
        long long dx = (long long)(x0 + i) * s + s / 2 - cx;
        long long dz = (long long)(z0 + j) * s + s / 2 - cz;
        if (d2(dx, dz) > R2 + slack) continue;
        int id = buf[j * w + i];
        total++;
        if (!mask_has(mask, id)) continue;
        hit++;
        if (mode == 0) return 1;
        if (mode == 1) return 0;
        if (mode == 2) got[id >> 5] |= 1u << (id & 31);
    }
    if (mode == 0) return 0;
    if (mode == 1) return 1;
    if (mode == 2)
    {
        for (int k = 0; k < 8; k++) if ((got[k] & want[k]) != want[k]) return 0;
        return 1;
    }
    if (total == 0) return 0;
    double pct = 100.0 * hit / total;
    return pct >= lo && pct <= hi;
}

static int biome_check(int dim, int cx, int cz, int R, const int32_t *mask,
                       int mode, int qy, int lo, int hi)
{
    int limit = (g_mc >= MC_1_18 || dim != DIM_OVERWORLD) ? 72 : 256;
    if (mode == 3) limit = limit * 2 / 3;
    return biome_check_lim(dim, cx, cz, R, mask, mode, qy, lo, hi, limit);
}

// Structures with guaranteed loot chests -> how many (0 = none guaranteed)
static int chest_count(int st, int x, int z)
{
    switch (st)
    {
    case Desert_Pyramid: return 4;
    case Jungle_Pyramid: return 2;
    case Treasure: case Shipwreck: case Ruined_Portal: case Outpost: return 1;
    case Igloo:
    {
        StructureVariant sv;
        getVariant(&sv, Igloo, g_mc, g_seed, x, z, -1);
        return sv.basement ? 1 : 0;
    }
    }
    return 0;
}

// Is there a spot within R of the centre where structures within D blocks of
// each other add up to >= N guaranteed chests?
static int chests_check(int cx, int cz, int R, int N, int D)
{
    static const int types[] = { Desert_Pyramid, Jungle_Pyramid, Igloo, Treasure, Shipwreck, Ruined_Portal, Outpost };
    static Pos pts[512]; static int cnt[512];
    int np = 0, E = R + D;
    for (size_t t = 0; t < sizeof(types) / sizeof(types[0]); t++)
    {
        int st = types[t];
        StructureConfig sc;
        if (!getStructureConfig(st, g_mc, &sc) || sc.dim != DIM_OVERWORLD) continue;
        int reg = sc.regionSize * 16;
        for (int rz = floordiv(cz - E, reg) - 1; rz <= floordiv(cz + E, reg) && np < 512; rz++)
        for (int rx = floordiv(cx - E, reg) - 1; rx <= floordiv(cx + E, reg) && np < 512; rx++)
        {
            Pos p;
            if (!getStructurePos(st, g_mc, g_seed, rx, rz, &p)) continue;
            if (d2(p.x - cx, p.z - cz) > (long long) E * E) continue;
            int c = chest_count(st, p.x, p.z);
            if (!c || !viable(st, &sc, p.x, p.z)) continue;
            pts[np] = p; cnt[np] = c; np++;
        }
    }
    long long D2 = (long long) D * D;
    for (int i = 0; i < np; i++)
    {
        if (d2(pts[i].x - cx, pts[i].z - cz) > (long long) R * R) continue;
        int n = 0;
        for (int j = 0; j < np; j++)
            if (d2(pts[j].x - pts[i].x, pts[j].z - pts[i].z) <= D2) n += cnt[j];
        if (n >= N) return 1;
    }
    return 0;
}

// Structure placement info for the UI's impossibility checks:
// outbuf = [regionSize, chunkRange, dim, available]
EXPORT(eng_struct_info) int *eng_struct_info(int st)
{
    StructureConfig sc;
    int ok = getStructureConfig(st, g_mc, &sc);
    outbuf[0] = ok ? sc.regionSize : 0; outbuf[1] = ok ? sc.chunkRange : 0;
    outbuf[2] = ok ? sc.dim : 99; outbuf[3] = ok;
    return outbuf;
}

static int struct_base(int st) { return st == ST_END_CITY_SHIP ? End_City : st; }

// Counts candidate positions (no biome check) up to 'limit'.
static int struct_candidates(int st, int cx, int cz, int R, int limit)
{
    StructureConfig sc;
    st = struct_base(st);
    if (!getStructureConfig(st, g_mc, &sc)) return 0;
    int reg = sc.regionSize * 16;
    long long R2 = (long long) R * R;
    int n = 0;
    for (int rz = floordiv(cz - R, reg) - 1; rz <= floordiv(cz + R, reg); rz++)
    for (int rx = floordiv(cx - R, reg) - 1; rx <= floordiv(cx + R, reg); rx++)
    {
        Pos p;
        if (!getStructurePos(st, g_mc, g_seed, rx, rz, &p)) continue;
        if (d2(p.x - cx, p.z - cz) <= R2 && ++n >= limit) return n;
    }
    return n;
}

// Counts viable structures (with variant requirements) up to 'limit'.
static int struct_count_r(const int32_t *f, int cx, int cz, int R, int limit);
static int struct_count(const int32_t *f, int cx, int cz, int limit) { return struct_count_r(f, cx, cz, f[2], limit); }

static SurfaceNoise snO;
static int seededSNO_seed_valid = 0;
static uint64_t seededSNO_seed = 0;

// approximate surface height (blocks) at a block position
static int approx_height(int bx, int bz)
{
    if (!seededSNO_seed_valid || seededSNO_seed != g_seed)
    {
        initSurfaceNoise(&snO, DIM_OVERWORLD, g_seed);
        seededSNO_seed = g_seed; seededSNO_seed_valid = 1;
    }
    float y = 0; int id;
    if (mapApproxHeight(&y, &id, gen_for(DIM_OVERWORLD), &snO, bx >> 2, bz >> 2, 1, 1)) return -9999;
    return (int) y;
}

static int struct_exists_near(int st, int x, int z, int D)
{
    int32_t tmp[FREC] = {0};
    tmp[0] = F_STRUCT; tmp[1] = st; tmp[2] = D; tmp[3] = 1; tmp[4] = -1;
    return struct_count_r(tmp, x, z, D, 1) >= 1;
}

// "where" conditions for one structure at p (see the record layout above)
static int struct_where(const int32_t *f, int st, int dim, Pos p)
{
    int pf = f[16];
    if (!pf) return 1;
    int bx = p.x + 8, bz = p.z + 8;
    Generator *g = gen_for(dim);
    if (pf & 3)
    {
        int id = getBiomeAt(g, 4, bx >> 2, f[17], bz >> 2);
        int in = mask_has(f + 24, id);
        if ((pf & 1) && !in) return 0;
        if ((pf & 2) && in) return 0;
    }
    if (pf & 12)
    {
        int id = getBiomeAt(g, 4, bx >> 2, f[18], bz >> 2);
        int in = mask_has(f + 32, id);
        if ((pf & 4) && !in) return 0;
        if ((pf & 8) && in) return 0;
    }
    if (pf & 16)
    {
        if (dim != DIM_OVERWORLD) return 0;
        int y = approx_height(bx, bz);
        if (y < f[19] || y > f[20]) return 0;
    }
    if ((pf & 64) && chest_count(st, p.x, p.z) < f[23]) return 0;
    if (pf & 128)
    {
        StructureVariant sv;
        getVariant(&sv, Igloo, g_mc, g_seed, p.x, p.z, -1);
        if (!sv.basement) return 0;
    }
    if (pf & (256 | 512))
    {
        StructureVariant sv;
        int id = getBiomeAt(g, 4, bx >> 2, 15, bz >> 2);
        getVariant(&sv, st, g_mc, g_seed, p.x, p.z, id);
        if ((pf & 256) && !sv.giant) return 0;
        if ((pf & 512) && !sv.underground) return 0;
    }
    if ((pf & 32) && !struct_exists_near(f[21], p.x, p.z, f[22])) return 0;
    return 1;
}

static int struct_count_r(const int32_t *f, int cx, int cz, int R, int limit)
{
    int st = f[1], variant = f[5], flags = f[6];
    int wantShip = (st == ST_END_CITY_SHIP);
    st = struct_base(st);
    StructureConfig sc;
    if (!getStructureConfig(st, g_mc, &sc)) return 0;
    int reg = sc.regionSize * 16;
    long long R2 = (long long) R * R;
    int n = 0;
    for (int rz = floordiv(cz - R, reg) - 1; rz <= floordiv(cz + R, reg); rz++)
    for (int rx = floordiv(cx - R, reg) - 1; rx <= floordiv(cx + R, reg); rx++)
    {
        Pos p;
        if (!getStructurePos(st, g_mc, g_seed, rx, rz, &p)) continue;
        if (d2(p.x - cx, p.z - cz) > R2) continue;
        int v = viable_ex(st, &sc, p.x, p.z, st == Village ? (uint32_t) variant : 0);
        if (!v) continue;
        if (wantShip && !end_city_has_ship(p.x, p.z)) continue;
        if (st == Village && (flags & 3) && g_mc >= MC_1_14)
        {
            int ab = village_abandoned(p.x, p.z, v);
            if ((flags & 1) && !ab) continue;
            if ((flags & 2) && ab) continue;
        }
        if (!struct_where(f, st, sc.dim, p)) continue;
        if (++n >= limit) return n;
    }
    return n;
}

static int stronghold_count(int cx, int cz, int R, int limit)
{
    StrongholdIter sh;
    Pos ap = initFirstStronghold(&sh, g_mc, stronghold_seed());
    long long R2s = (long long)(R + 112) * (R + 112);
    Generator *g = gen_for(DIM_OVERWORLD);
    double cd = __builtin_sqrt((double) cx * cx + (double) cz * cz);
    int n = 0;
    for (int i = 0; i < 128; i++)
    {
        int near = d2(ap.x - cx, ap.z - cz) <= R2s;
        // snapping moves a stronghold at most ~128 blocks, so one this deep
        // inside the radius counts without knowing exactly where it lands
        int inside = R > 128 && d2(ap.x - cx, ap.z - cz) <= (long long)(R - 128) * (R - 128);
        // 1.19.3+: biome snapping uses its own forked RNG, so strongholds whose
        // exact spot doesn't matter skip the (expensive) biome scan
        int more = nextStronghold(&sh, (g_mc > MC_1_19_2 && (!near || inside)) ? NULL : g);
        if (inside || (near && d2(sh.pos.x - cx, sh.pos.z - cz) <= (long long) R * R))
            if (++n >= limit) return n;
        if (more <= 0) break;
        ap = sh.nextapprox;
        // rings only grow outward; stop once every remaining one is too far
        if (sh.dist * 16.0 - 224.0 - cd > R) break;
    }
    return n;
}

static int slime_count(int cx, int cz, int R, int limit)
{
    long long R2 = (long long) R * R;
    int n = 0;
    for (int z = floordiv(cz - R, 16); z <= floordiv(cz + R, 16); z++)
    for (int x = floordiv(cx - R, 16); x <= floordiv(cx + R, 16); x++)
    {
        if (d2(x * 16 + 8 - cx, z * 16 + 8 - cz) > R2) continue;
        if (isSlimeChunk(g_seed, x, z) && ++n >= limit) return n;
    }
    return n;
}

// Is there a structure within S of the centre that has >= N of the same type
// (itself included) within D blocks of it?
static int cluster_check(int st, int cx, int cz, int S, int D, int N, int checkViable)
{
    Pos pts[256];
    int np = 0;
    StructureConfig sc;
    st = struct_base(st);
    if (!getStructureConfig(st, g_mc, &sc)) return 0;
    int reg = sc.regionSize * 16, E = S + D;
    for (int rz = floordiv(cz - E, reg) - 1; rz <= floordiv(cz + E, reg) && np < 256; rz++)
    for (int rx = floordiv(cx - E, reg) - 1; rx <= floordiv(cx + E, reg) && np < 256; rx++)
    {
        Pos p;
        if (!getStructurePos(st, g_mc, g_seed, rx, rz, &p)) continue;
        if (d2(p.x - cx, p.z - cz) > (long long) E * E) continue;
        if (checkViable && !viable(st, &sc, p.x, p.z)) continue;
        pts[np++] = p;
    }
    long long D2 = (long long) D * D;
    for (int i = 0; i < np; i++)
    {
        if (d2(pts[i].x - cx, pts[i].z - cz) > (long long) S * S) continue;
        int n = 0;
        for (int j = 0; j < np; j++)
            if (d2(pts[j].x - pts[i].x, pts[j].z - pts[i].z) <= D2) n++;
        if (n >= N) return 1;
    }
    return 0;
}

static int dim_of_struct(int st)
{
    StructureConfig sc;
    if (!getStructureConfig(struct_base(st), g_mc, &sc)) return 99;
    return sc.dim;
}

typedef struct { int ox, oz, nx, nz, fixedCenter; } Centre;

// One filter in one pass. Returns 0 if it fails, 1 otherwise (including
// "nothing to check in this pass").
static int eval_one(const int32_t *f, int pass, const Centre *c)
{
    switch (f[0])
    {
    case F_SPAWN_DIST:
        if (pass != 0) return 1;
        {
            Pos sp = spawn_cached();
            long long dd = d2(sp.x, sp.z);
            if (dd > (long long) f[2] * f[2]) return 0;
            if (dd < (long long) f[3] * f[3]) return 0;
        }
        return 1;
    case F_SPAWN_BIOME:
        if (pass == 0)
        {
            Pos sp = spawn_cached();
            int id = getBiomeAt(gen_for(DIM_OVERWORLD), 4, sp.x >> 2, 15, sp.z >> 2);
            if (mask_has(f + 8, id) == (f[1] != 0)) return 0;
        }
        else if (pass == 2 && f[2] > 0 && !f[1])
        {   // biome size: the spawn biome(s) cover >= p3 % of a radius-p2 circle
            Pos sp = spawn_cached();
            if (!biome_check_lim(DIM_OVERWORLD, sp.x, sp.z, f[2], f + 8, 3, 15,
                                 f[3] > 0 ? f[3] : 90, 100, 112)) return 0;
        }
        return 1;
    case F_SPAWN_HEIGHT:
        if (pass != 0) return 1;
        {
            int y = eng_spawn_height();
            if (y < f[2] || y > f[3]) return 0;
        }
        return 1;
    case F_CHESTS:
        if (pass != 1) return 1;
        return chests_check(c->ox, c->oz, f[2], f[3], f[4] > 0 ? f[4] : 16);
    case F_SLIME:
        if (pass != 1) return 1;
        return slime_count(c->ox, c->oz, f[2], f[3]) >= f[3];
    case F_STRUCT:
        if (pass != 1) return 1;
        {
            int sd = dim_of_struct(f[1]);
            int cx = sd == DIM_OVERWORLD ? c->ox : sd == DIM_NETHER ? c->nx : 0;
            int cz = sd == DIM_OVERWORLD ? c->oz : sd == DIM_NETHER ? c->nz : 0;
            int mn = f[3], mx = f[4];
            int limit = mx >= 0 ? mx + 1 : (mn > 0 ? mn : 1);
            int n = struct_count(f, cx, cz, limit);
            if (n < mn) return 0;
            if (mx >= 0 && n > mx) return 0;
        }
        return 1;
    case F_CLUSTER:
        if (pass != 1) return 1;
        {
            int sd = dim_of_struct(f[1]);
            int cx = sd == DIM_OVERWORLD ? c->ox : sd == DIM_NETHER ? c->nx : 0;
            int cz = sd == DIM_OVERWORLD ? c->oz : sd == DIM_NETHER ? c->nz : 0;
            return cluster_check(f[1], cx, cz, f[2], f[3], f[4], 1);
        }
    case F_STRONGHOLD:
        if (pass != 1) return 1;
        {
            int mn = f[3] > 0 ? f[3] : 0, mx = f[4];
            int limit = mx >= 0 ? mx + 1 : (mn > 0 ? mn : 1);
            int n = stronghold_count(c->ox, c->oz, f[2], limit);
            if (n < mn) return 0;
            if (mx >= 0 && n > mx) return 0;
        }
        return 1;
    case F_BIOME:
        if (pass != 2) return 1;
        {
            int dim = f[1];
            int cx = dim == DIM_OVERWORLD ? c->ox : dim == DIM_NETHER ? c->nx : 0;
            int cz = dim == DIM_OVERWORLD ? c->oz : dim == DIM_NETHER ? c->nz : 0;
            return biome_check(dim, cx, cz, f[2], f + 8, f[3], f[4], f[5], f[6]);
        }
    }
    return 1;
}

static int test_seed(uint64_t seed)
{
    set_seed(seed);
    int center = filters[0];
    int nf = filters[1];
    if (nf > FMAX) nf = FMAX;
    Centre c = { 0, 0, 0, 0, center != 1 };
    if (center == 2) { c.ox = filters[2]; c.oz = filters[3]; }

    // Phase A: checks that need neither biomes nor the spawn point
    // (only for filters that must match; "or" groups are checked at the end).
    for (int i = 0; i < nf; i++)
    {
        const int32_t *f = filters + FHDR + i * FREC;
        if (f[7]) continue;
        if (f[0] == F_SLIME && c.fixedCenter)
        {
            if (slime_count(c.ox, c.oz, f[2], f[3]) < f[3]) return 0;
        }
        else if (f[0] == F_STRUCT || f[0] == F_CLUSTER)
        {
            int sd = dim_of_struct(f[1]);
            if (sd == 99) return 0;
            if (sd != DIM_END && !c.fixedCenter) continue;
            int cx = sd == DIM_OVERWORLD ? c.ox : sd == DIM_NETHER ? floordiv(c.ox, 8) : 0;
            int cz = sd == DIM_OVERWORLD ? c.oz : sd == DIM_NETHER ? floordiv(c.oz, 8) : 0;
            if (f[0] == F_STRUCT)
            {
                int mn = f[3];
                if (mn > 0 && struct_candidates(f[1], cx, cz, f[2], mn) < mn) return 0;
            }
            else if (!cluster_check(f[1], cx, cz, f[2], f[3], f[4], 0)) return 0;
        }
    }

    if (center == 1)
    {
        // Cheap pre-check: the first coarse pass of the spawn search puts the
        // spawn within 640 blocks of P1, so a structure within R of spawn must
        // be within R + 640 of P1. Rejects most seeds before the full search.
        if (g_mc >= MC_1_18 && g_wt != WT_FLAT)
        {
            Pos p1 = {0, 0};
            int haveP1 = 0;
            for (int i = 0; i < nf; i++)
            {
                const int32_t *f = filters + FHDR + i * FREC;
                if (f[7] || f[0] != F_STRUCT || f[3] < 1 || dim_of_struct(f[1]) != DIM_OVERWORLD) continue;
                if (!haveP1) { p1 = findFittestPosCoarse(gen_for(DIM_OVERWORLD)); haveP1 = 1; }
                if (struct_count_r(f, p1.x, p1.z, f[2] + 640, f[3]) < f[3]) return 0;
            }
        }
        Pos sp = spawn_cached();
        c.ox = sp.x; c.oz = sp.z;
    }
    c.nx = floordiv(c.ox, 8); c.nz = floordiv(c.oz, 8); // nether centre

    // Phase B: filters that must match, cheapest first.
    for (int pass = 0; pass < 3; pass++)
    for (int i = 0; i < nf; i++)
    {
        const int32_t *f = filters + FHDR + i * FREC;
        if (!f[7] && !eval_one(f, pass, &c)) return 0;
    }

    // "or" groups: each needs at least one member to fully match.
    for (int i = 0; i < nf; i++)
    {
        int grp = filters[FHDR + i * FREC + 7];
        if (!grp) continue;
        int seenBefore = 0;
        for (int j = 0; j < i; j++) if (filters[FHDR + j * FREC + 7] == grp) { seenBefore = 1; break; }
        if (seenBefore) continue;
        int ok = 0;
        for (int j = i; j < nf && !ok; j++)
        {
            const int32_t *f = filters + FHDR + j * FREC;
            if (f[7] != grp) continue;
            int all = 1;
            for (int pass = 0; pass < 3 && all; pass++) all = eval_one(f, pass, &c);
            ok = all;
        }
        if (!ok) return 0;
    }
    return 1;
}

static uint64_t splitmix(uint64_t x)
{
    x += 0x9E3779B97F4A7C15ULL;
    x = (x ^ (x >> 30)) * 0xBF58476D1CE4E5B9ULL;
    x = (x ^ (x >> 27)) * 0x94D049BB133111EBULL;
    return x ^ (x >> 31);
}

static uint64_t found[256];
EXPORT(eng_found) uint64_t *eng_found(void) { return found; }

// Tests 'count' seeds. random=1: seeds are splitmix(base+i), else base+i.
// Matching seeds are written to found[]; returns how many (<= 256).
EXPORT(eng_search) int eng_search(uint64_t base, int count, int random)
{
    int n = 0;
    for (int i = 0; i < count && n < 256; i++)
    {
        uint64_t s = random ? splitmix(base + (uint64_t) i) : base + (uint64_t) i;
        if (test_seed(s)) found[n++] = s;
    }
    return n;
}

// ---------------------------------------------------------------------------
// Verification helpers (used by tools/verify-server.mjs and tools/check-tags.mjs)
// ---------------------------------------------------------------------------

int isStrongholdBiome(int mc, int id);

// Biome ids for w*h cells at scale 4 and a given quart-Y.
EXPORT(eng_map_y) int *eng_map_y(int dim, int x, int z, int w, int h, int qy)
{
    Generator *g = gen_for(dim);
    Range r = { 4, x, z, w, h, qy, 1 };
    int *buf = ensure_cache(getMinCacheSize(g, 4, w, 1, h));
    if (!buf || genBiomes(g, buf, r)) return NULL;
    return buf;
}

EXPORT(eng_viable_biome) int eng_viable_biome(int st, int id) { return isViableFeatureBiome(g_mc, st, id); }
EXPORT(eng_sh_biome) int eng_sh_biome(int id) { return isStrongholdBiome(g_mc, id); }

// Cheap spawn estimate (climate search only, no surface refinement).
EXPORT(eng_spawn_estimate) int *eng_spawn_estimate(void)
{
    Pos p = estimateSpawn(gen_for(DIM_OVERWORLD), NULL);
    outbuf[0] = p.x; outbuf[1] = p.z;
    return outbuf;
}

// Approximate ground height (blocks) at a block position (Overworld).
EXPORT(eng_height_at) int eng_height_at(int x, int z) { return approx_height(x, z); }
