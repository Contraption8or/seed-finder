// Applies Seed Finder's additions (Minecraft 1.21.5 - 26.3) to a fresh
// cubiomes checkout. Run from the repo root: node tools/patch-cubiomes.cjs
// Every replacement must match exactly once, otherwise it aborts.
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'cubiomes');

function patch(file, pairs, marker = 'Seed Finder addition') {
  const full = path.join(dir, file);
  const raw = fs.readFileSync(full, 'utf8');
  const crlf = raw.includes('\r\n');
  let s = raw.replace(/\r\n/g, '\n');
  if (s.includes(marker)) { console.log(`already patched (${marker})`, file); return; }
  for (const [a, b] of pairs) {
    const n = s.split(a).length - 1;
    if (n !== 1) throw new Error(`${file}: expected 1 match, got ${n} for: ${a.slice(0, 80)}`);
    s = s.replace(a, b);
  }
  fs.writeFileSync(full, crlf ? s.replace(/\n/g, '\r\n') : s);
  console.log('patched', file);
}

patch('biomes.h', [
  [`    MC_1_21_WD, // Winter Drop, version TBA
    MC_1_21 = MC_1_21_WD,
    MC_NEWEST = MC_1_21,`,
   `    MC_1_21_WD, // Winter Drop (1.21.4)
    // --- Seed Finder additions (see tools/gen-btree.mjs) ---
    MC_1_21_5,  // 1.21.5 - 1.21.8: pale gardens also at negative weirdness
    MC_1_21_9,  // 1.21.9 - 26.1.2: strongholds may snap to cherry groves
    MC_26_2,    // 26.2: sulfur caves
    MC_26_3,    // 26.3: dappled forest, abandoned camps
    MC_1_21 = MC_1_21_WD,
    MC_NEWEST = MC_26_3,`],
  [`    pale_garden                     = 186,
};`,
   `    pale_garden                     = 186,
    // 26.2 / 26.3 (Seed Finder addition)
    dappled_forest                  = 187,
    sulfur_caves                    = 188,
};`],
]);

patch('biomes.c', [
  [`        if (id == pale_garden)
            return mc >= MC_1_21_WD;`,
   `        if (id == pale_garden)
            return mc >= MC_1_21_WD;

        // Seed Finder addition
        if (id == sulfur_caves)
            return mc >= MC_26_2;

        if (id == dappled_forest)
            return mc >= MC_26_3;`],
]);

patch('util.c', [
  [`    case MC_1_21_WD: return "1.21 WD"; break;`,
   `    case MC_1_21_WD: return "1.21 WD"; break;
    // Seed Finder addition
    case MC_1_21_5: return "1.21.5"; break;
    case MC_1_21_9: return "1.21.9"; break;
    case MC_26_2:   return "26.2"; break;
    case MC_26_3:   return "26.3"; break;`],
  [`    if (!strcmp(s, "1.21"))     return MC_1_21;`,
   `    if (!strcmp(s, "26.3"))     return MC_26_3;
    if (!strcmp(s, "26.2"))     return MC_26_2;
    if (!strcmp(s, "1.21.9"))   return MC_1_21_9;
    if (!strcmp(s, "1.21.5"))   return MC_1_21_5;
    if (!strcmp(s, "1.21"))     return MC_1_21;`],
  [`    case pale_garden: return "pale_garden";`,
   `    case pale_garden: return "pale_garden";
    case dappled_forest: return "dappled_forest";
    case sulfur_caves: return "sulfur_caves";`],
  [`    setColor(colors, pale_garden,                      0x696d95); // -`,
   `    setColor(colors, pale_garden,                      0x696d95); // -
    setColor(colors, dappled_forest,                   0x6f9a3a);
    setColor(colors, sulfur_caves,                     0xc9b83a);`],
  [`    case Trial_Chambers:    return "trial_chambers";`,
   `    case Trial_Chambers:    return "trial_chambers";
    case Abandoned_Camp:    return "abandoned_camp";`],
]);

patch('finders.h', [
  [`    Trial_Chambers,
    FEATURE_NUM`, `    Trial_Chambers,
    Abandoned_Camp, // 26.3 (Seed Finder addition)
    FEATURE_NUM`],
]);

patch('finders.c', [
  [`    s_trial_chambers        = { 94251327, 34, 22, Trial_Chambers,   0,0},`,
   `    s_trial_chambers        = { 94251327, 34, 22, Trial_Chambers,   0,0},
    s_abandoned_camp        = { 91231127, 37, 29, Abandoned_Camp,   0,0}, // Seed Finder addition`],
  [`    case Trial_Chambers:
        *sconf = s_trial_chambers;
        return mc >= MC_1_21_1;`,
   `    case Trial_Chambers:
        *sconf = s_trial_chambers;
        return mc >= MC_1_21_1;
    case Abandoned_Camp:
        *sconf = s_abandoned_camp;
        return mc >= MC_26_3;`],
  [`    case Trail_Ruins:
    case Trial_Chambers:
        *pos = getFeaturePos(sconf, seed, regX, regZ);
        return 1;`,
   `    case Trail_Ruins:
    case Trial_Chambers:
    case Abandoned_Camp:
        *pos = getFeaturePos(sconf, seed, regX, regZ);
        return 1;`],
  [`    case Mansion:
        if (mc <= MC_1_10) return 0;
        return biomeID == dark_forest || biomeID == dark_forest_hills;`,
   `    case Mansion:
        if (mc <= MC_1_10) return 0;
        if (biomeID == pale_garden) return mc >= MC_1_21_5;
        return biomeID == dark_forest || biomeID == dark_forest_hills;

    case Abandoned_Camp:
        if (mc < MC_26_3) return 0;
        switch (biomeID) {
        case bamboo_jungle: case birch_forest: case cherry_grove:
        case dappled_forest: case flower_forest: case forest: case meadow:
        case old_growth_birch_forest: case old_growth_pine_taiga:
        case old_growth_spruce_taiga: case pale_garden: case savanna:
        case snowy_taiga: case sparse_jungle: case swamp: case taiga:
        case windswept_forest: case wooded_badlands:
            return 1;
        default:
            return 0;
        }`],
  [`    case mangrove_swamp:
    case deep_dark:
        return 0;
    default:
        return 1;
    }
}`,
   `    case mangrove_swamp:
    case deep_dark:
        return 0;
    case cherry_grove:
        return mc >= MC_1_21_9;
    case dappled_forest: // not in #stronghold_biased_to (26.3)
        return 0;
    default:
        return 1;
    }
}`],
  [`    case Ruined_Portal:
    case Ruined_Portal_N:
        if (g->mc <= MC_1_15)
            goto L_not_viable;
        goto L_viable;`,
   `    case Ruined_Portal:
    case Ruined_Portal_N:
        if (g->mc <= MC_1_15)
            goto L_not_viable;
        goto L_viable;
    case Abandoned_Camp:
        if (g->mc < MC_26_3)
            goto L_not_viable;
        {   // jigsaw start piece (a small tent) rotated around the chunk
            // origin; the biome is checked at its centre at surface height
            uint64_t rng = chunkGenerateRnd(g->seed, chunkX, chunkZ);
            switch (nextInt(&rng, 4)) {
                case 0: sampleX = +7; sampleZ = +7; break;
                case 1: sampleX = -7; sampleZ = +7; break;
                case 2: sampleX = -7; sampleZ = -7; break;
                default: sampleX = +7; sampleZ = -7; break;
            }
            sampleX = (chunkX * 32 + sampleX) / 2 >> 2;
            sampleZ = (chunkZ * 32 + sampleZ) / 2 >> 2;
            id = getBiomeAt(g, 0, sampleX, 319>>2, sampleZ);
        }
        if (id < 0 || !isViableFeatureBiome(g->mc, structureType, id))
            goto L_not_viable;
        goto L_viable;`],
]);

patch('biomenoise.c', [
  [`#include "tables/btree21wd.h"`,
   `#include "tables/btree21wd.h"
#include "tables/btree_ext.h" // Seed Finder addition: 1.21.5+ trees`],
  [`    const BiomeTree *bt;
    int idx;

    if (mc >= MC_1_21_WD)`,
   `    const BiomeTree *bt;
    int idx;

    if (mc >= MC_1_21_5)
        return climateToBiomeExt(mc, np, dat);

    if (mc >= MC_1_21_WD)`],
]);

// ---------------------------------------------------------------------------
// Stage 2: world types (Seed Finder world types)
//  - Amplified (1.18+): the overworld offset spline doubles every positive
//    leaf value (v < 0 ? v : 2v), derivatives unchanged. Verified against the
//    official overworld_amplified/offset density function.
//  - Superflat / Single Biome: a fixed overworld biome for every lookup.
// ---------------------------------------------------------------------------
const WT = 'Seed Finder world types';
patch('biomenoise.h', [
  [`int climateToBiome(int mc, const uint64_t np[6], uint64_t *dat);`,
   `int climateToBiome(int mc, const uint64_t np[6], uint64_t *dat);

// ${WT}: set before setupGenerator() / applySeed()
extern int g_sf_amplified;     // 1 = amplified offset spline (1.18+)
extern int g_sf_fixed_biome;   // >= 0: every overworld biome lookup returns this`],
], WT);
patch('biomenoise.c', [
  [`static Spline *createFixSpline(SplineStack *ss, float val)
{`,
   `int g_sf_amplified = 0;    // ${WT}
int g_sf_fixed_biome = -1;

static Spline *createFixSpline(SplineStack *ss, float val)
{
    if (g_sf_amplified && val > 0) // amplified: AMPLIFIED_OFFSET
        val *= 2.0F;`],
  [`int climateToBiome(int mc, const uint64_t np[6], uint64_t *dat)
{`,
   `int climateToBiome(int mc, const uint64_t np[6], uint64_t *dat)
{
    if (g_sf_fixed_biome >= 0) // ${WT}: single biome / superflat
        return g_sf_fixed_biome;`],
], WT);
patch('generator.c', [
  [`int genArea(const Layer *layer, int *out, int areaX, int areaZ, int areaWidth, int areaHeight)
{`,
   `int genArea(const Layer *layer, int *out, int areaX, int areaZ, int areaWidth, int areaHeight)
{
    if (g_sf_fixed_biome >= 0) // ${WT}: single biome / superflat (layered versions)
    {
        for (int i = 0; i < areaWidth * areaHeight; i++) out[i] = g_sf_fixed_biome;
        return 0;
    }`],
], WT);
// Fixed-biome worlds (superflat, single biome): FixedBiomeSource.findBiomeHorizontal
// doesn't scan; it returns a random point in the square around the target.
// (Verified against the official 26.3 server: stronghold rings for seeds 0, 158.)
patch('finders.c', [
  [`    Pos out = {x, z};
    int i, j, found;
    found = 0;
`, `    Pos out = {x, z};
    int i, j, found;
    found = 0;

    if (g_sf_fixed_biome >= 0 && g->dim == DIM_OVERWORLD) // ${WT}
    {
        if (!id_matches(g_sf_fixed_biome, validB, validM))
        {
            if (passes) *passes = 0;
            return out;
        }
        out.x = x - radius + nextInt(rng, 2 * radius + 1);
        out.z = z - radius + nextInt(rng, 2 * radius + 1);
        if (passes) *passes = 1;
        return out;
    }
`],
], WT);

// ---------------------------------------------------------------------------
// Stage 3: speed (Seed Finder perf). Results are identical; only work that
// cannot change the answer is skipped.
//  - Spawn search: climate parameters are added to a point's "fitness" one at
//    a time (cheapest-to-matter first) and the point is dropped as soon as it
//    can no longer beat the best one. Temperature/humidity/erosion only count
//    when outside [-1, 1], so they are rarely needed.
//  - findFittestPosCoarse(): the first (coarse) spawn pass, so callers can
//    bound where the spawn can be (within ~640 blocks of it) cheaply.
// ---------------------------------------------------------------------------
const PERF = 'Seed Finder perf';
patch('finders.c', [
  [`static
void findFittest(const Generator *g, Pos *pos, uint64_t *fitness, double maxrad, double step)`,
   `// ${PERF}: exact fitness, or UINT64_MAX once it can't beat 'best'
static inline uint64_t sf_sq_out(int64_t v, int64_t lo, int64_t hi)
{
    int64_t q = v > hi ? v - hi : v < lo ? lo - v : 0;
    return (uint64_t)(q * q);
}

static inline uint64_t sf_fit_from_ds(const Generator *g, uint64_t ds, int x, int z)
{
    uint64_t a = (int64_t)x*x, b = (int64_t)z*z;
    if (g->mc <= MC_1_21_1)
    {
        double s = (double)(a + b) / (2500 * 2500);
        return (uint64_t)(s*s * 1e8) + ds;
    }
    return ds * (2048LL * 2048LL) + a + b;
}

static uint64_t calcFitnessBounded(const Generator *g, int x, int z, uint64_t best)
{
    // the distance-from-origin term alone already loses: no sampling needed
    if (sf_fit_from_ds(g, 0, x, z) >= best) return UINT64_MAX;
    const BiomeNoise *bn = &g->bn;
    int qx = x >> 2, qz = z >> 2;
    double px = qx, pz = qz;
    px += sampleDoublePerlin(&bn->climate[NP_SHIFT], qx, 0, qz) * 4.0;
    pz += sampleDoublePerlin(&bn->climate[NP_SHIFT], qz, qx, 0) * 4.0;

    float c = sampleDoublePerlin(&bn->climate[NP_CONTINENTALNESS], px, 0, pz);
    uint64_t ds = sf_sq_out((int64_t)(10000.0F*c), -1100, 10000);
    if (sf_fit_from_ds(g, ds, x, z) >= best) return UINT64_MAX;

    float w = sampleDoublePerlin(&bn->climate[NP_WEIRDNESS], px, 0, pz);
    int64_t wn = (int64_t)(10000.0F*w);
    uint64_t w1 = sf_sq_out(wn, -10000, -1600), w2 = sf_sq_out(wn, 1600, 10000);
    ds += w1 < w2 ? w1 : w2;
    if (sf_fit_from_ds(g, ds, x, z) >= best) return UINT64_MAX;

    float e = sampleDoublePerlin(&bn->climate[NP_EROSION], px, 0, pz);
    ds += sf_sq_out((int64_t)(10000.0F*e), -10000, 10000);
    if (sf_fit_from_ds(g, ds, x, z) >= best) return UINT64_MAX;

    float t = sampleDoublePerlin(&bn->climate[NP_TEMPERATURE], px, 0, pz);
    float h = sampleDoublePerlin(&bn->climate[NP_HUMIDITY], px, 0, pz);
    ds += sf_sq_out((int64_t)(10000.0F*t), -10000, 10000);
    ds += sf_sq_out((int64_t)(10000.0F*h), -10000, 10000);
    return sf_fit_from_ds(g, ds, x, z);
}

static
void findFittest(const Generator *g, Pos *pos, uint64_t *fitness, double maxrad, double step)`],
  [`            uint64_t fit = calcFitness(g, x, z);
            // Then update pos and fitness if combined total is lower/better`,
   `            uint64_t fit = calcFitnessBounded(g, x, z, *fitness); // ${PERF}
            // Then update pos and fitness if combined total is lower/better`],
  [`static
Pos findFittestPos(const Generator *g)
{`,
   `// ${PERF}: only the first, coarse pass of the spawn search. The final spawn
// is within 512 (second pass) + 16 (chunk centre) + 96 (surface search) blocks.
Pos findFittestPosCoarse(const Generator *g)
{
    Pos spawn = {0, 0};
    uint64_t fitness = calcFitness(g, 0, 0);
    findFittest(g, &spawn, &fitness, 2048.0, 512.0);
    return spawn;
}

static
Pos findFittestPos(const Generator *g)
{`],
], PERF);
patch('finders.h', [
  [`Pos estimateSpawn(const Generator *g, uint64_t *rng);`,
   `Pos estimateSpawn(const Generator *g, uint64_t *rng);

// ${PERF}: first coarse pass of the 1.18+ spawn search (see finders.c)
Pos findFittestPosCoarse(const Generator *g);`],
], PERF);
// Biome pre-screen: when asking "is this one of these surface biomes?", a point
// can only qualify if its temperature/humidity fall inside the union of those
// biomes' parameter boxes (the overworld boxes tile the climate space, and a
// surface biome only wins inside its own box). Points outside skip the other
// noises and the tree lookup and come back as -2 ("not one of them").
patch('biomenoise.h', [
  [`extern int g_sf_fixed_biome;   // >= 0: every overworld biome lookup returns this`,
   `extern int g_sf_fixed_biome;   // >= 0: every overworld biome lookup returns this

// ${PERF}: pre-screen for target biomes (see biomenoise.c)
extern int g_sf_prune_on;
int sf_biome_prune_setup(int mc, const uint32_t mask[8]);`],
], PERF);
patch('biomenoise.c', [
  [`int sampleBiomeNoise(const BiomeNoise *bn, int64_t *np, int x, int y, int z,
    uint64_t *dat, uint32_t sample_flags)
{`,
   `// ${PERF}: climate pre-screen ------------------------------------------------
int g_sf_prune_on = 0;
static int64_t g_sf_tlo, g_sf_thi, g_sf_hlo, g_sf_hhi;

static void sf_range_add(int64_t *lo, int64_t *hi, int32_t a, int32_t b, int *first)
{
    if (*first || a < *lo) *lo = a;
    if (*first || b > *hi) *hi = b;
}

// Sets up the pre-screen for the biomes in 'mask'. Returns 1 if it can be
// used (all targets are surface biomes in a 1.18+ tree), else 0.
int sf_biome_prune_setup(int mc, const uint32_t mask[8])
{
    g_sf_prune_on = 0;
    if (mc < MC_1_18 || g_sf_fixed_biome >= 0) return 0;
    int first = 1, any = 0;
    int64_t tlo = 0, thi = 0, hlo = 0, hhi = 0;
    #define SF_IN(id) ((id) >= 0 && (id) < 256 && ((mask[(id) >> 5] >> ((id) & 31)) & 1))
    if (mc >= MC_1_21_5)
    {
        const ExtTree *t = mc >= MC_26_3 ? &ext263 : mc >= MC_26_2 ? &ext262 : &ext2115;
        for (int i = 0; i < t->len; i++)
        {
            const ExtNode *n = &t->nodes[i];
            if (n->count != 0 || !SF_IN(n->biome)) continue;
            const int32_t *dp = t->param[n->p[4]];
            if (!((dp[0] == 0 && dp[1] == 0) || (dp[0] == 10000 && dp[1] == 10000))) return 0; // cave biome
            const int32_t *tp = t->param[n->p[0]], *hp = t->param[n->p[1]];
            sf_range_add(&tlo, &thi, tp[0], tp[1], &first);
            sf_range_add(&hlo, &hhi, hp[0], hp[1], &first);
            first = 0; any = 1;
        }
        if (!any) return 0;
    }
    else
    {
        const uint64_t *nodes; const int32_t (*param)[2]; size_t len;
        if (mc >= MC_1_21_WD) { nodes = btree21wd_nodes; param = btree21wd_param; len = sizeof(btree21wd_nodes) / 8; }
        else if (mc >= MC_1_20_6) { nodes = btree20_nodes; param = btree20_param; len = sizeof(btree20_nodes) / 8; }
        else if (mc >= MC_1_19_4) { nodes = btree19_nodes; param = btree19_param; len = sizeof(btree19_nodes) / 8; }
        else if (mc >= MC_1_19_2) { nodes = btree192_nodes; param = btree192_param; len = sizeof(btree192_nodes) / 8; }
        else { nodes = btree18_nodes; param = btree18_param; len = sizeof(btree18_nodes) / 8; }
        for (size_t i = 0; i < len; i++)
        {
            uint64_t n = nodes[i];
            if ((n >> 56) != 0xFF) continue; // leaves only
            int id = (int)((n >> 48) & 0xFF);
            if (!SF_IN(id)) continue;
            const int32_t *dp = param[(n >> 32) & 0xFF];
            if (!((dp[0] == 0 && dp[1] == 0) || (dp[0] == 10000 && dp[1] == 10000))) return 0;
            const int32_t *tp = param[n & 0xFF], *hp = param[(n >> 8) & 0xFF];
            sf_range_add(&tlo, &thi, tp[0], tp[1], &first);
            sf_range_add(&hlo, &hhi, hp[0], hp[1], &first);
            first = 0; any = 1;
        }
        if (!any) return 0;
    }
    #undef SF_IN
    // beyond the edge of the climate space the nearest edge box wins
    g_sf_tlo = tlo <= -10000 ? INT64_MIN : tlo;  g_sf_thi = thi >= 10000 ? INT64_MAX : thi;
    g_sf_hlo = hlo <= -10000 ? INT64_MIN : hlo;  g_sf_hhi = hhi >= 10000 ? INT64_MAX : hhi;
    if (g_sf_tlo == INT64_MIN && g_sf_thi == INT64_MAX && g_sf_hlo == INT64_MIN && g_sf_hhi == INT64_MAX)
        return 0; // nothing to gain
    g_sf_prune_on = 1;
    return 1;
}

int sampleBiomeNoise(const BiomeNoise *bn, int64_t *np, int x, int y, int z,
    uint64_t *dat, uint32_t sample_flags)
{`],
  [`    c = sampleDoublePerlin(&bn->climate[NP_CONTINENTALNESS], px, 0, pz);
    e = sampleDoublePerlin(&bn->climate[NP_EROSION], px, 0, pz);
    w = sampleDoublePerlin(&bn->climate[NP_WEIRDNESS], px, 0, pz);
`,
   `    int have_th = 0;
    if (g_sf_prune_on && !np && !(sample_flags & SAMPLE_NO_BIOME)) // ${PERF}
    {
        t = sampleDoublePerlin(&bn->climate[NP_TEMPERATURE], px, 0, pz);
        int64_t tq = (int64_t)(10000.0F*t);
        if (tq < g_sf_tlo || tq > g_sf_thi) return -2;
        h = sampleDoublePerlin(&bn->climate[NP_HUMIDITY], px, 0, pz);
        int64_t hq = (int64_t)(10000.0F*h);
        if (hq < g_sf_hlo || hq > g_sf_hhi) return -2;
        have_th = 1;
    }

    c = sampleDoublePerlin(&bn->climate[NP_CONTINENTALNESS], px, 0, pz);
    e = sampleDoublePerlin(&bn->climate[NP_EROSION], px, 0, pz);
    w = sampleDoublePerlin(&bn->climate[NP_WEIRDNESS], px, 0, pz);
`],
  [`    t = sampleDoublePerlin(&bn->climate[NP_TEMPERATURE], px, 0, pz);
    h = sampleDoublePerlin(&bn->climate[NP_HUMIDITY], px, 0, pz);

    int64_t l_np[6];`,
   `    if (!have_th)
    {
        t = sampleDoublePerlin(&bn->climate[NP_TEMPERATURE], px, 0, pz);
        h = sampleDoublePerlin(&bn->climate[NP_HUMIDITY], px, 0, pz);
    }

    int64_t l_np[6];`],
], PERF);
