// Reads item/block textures straight out of the user's own Minecraft install
// (the launcher's versions/<v>/<v>.jar), so structure icons use the real game
// art without Seed Finder shipping any of Mojang's files.
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');

function minecraftDir() {
  if (process.env.SF_MINECRAFT_DIR) return process.env.SF_MINECRAFT_DIR;
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), '.minecraft');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'minecraft');
  return path.join(os.homedir(), '.minecraft');
}

const versionKey = (v) => v.split('.').map((n) => parseInt(n, 10) || 0);
const newer = (a, b) => {
  const x = versionKey(a), y = versionKey(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

// Newest release jar (e.g. 26.1.2 over 1.21.11); falls back to any jar.
function findJar() {
  const dir = path.join(minecraftDir(), 'versions');
  let best = null, anyJar = null;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const d of entries) {
    if (!d.isDirectory()) continue;
    const jar = path.join(dir, d.name, d.name + '.jar');
    if (!fs.existsSync(jar)) continue;
    if (/^\d+\.\d+(\.\d+)?$/.test(d.name)) { if (!best || newer(d.name, best.version)) best = { jar, version: d.name }; }
    else if (!anyJar) anyJar = { jar, version: d.name };
  }
  return best || anyJar;
}

// Minimal zip reader: central directory -> requested entries.
function readZipEntries(file, wanted) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, size - tailLen);
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('not a zip file');
    const cdSize = tail.readUInt32LE(eocd + 12), cdOff = tail.readUInt32LE(eocd + 16);
    const cd = Buffer.alloc(cdSize);
    fs.readSync(fd, cd, 0, cdSize, cdOff);
    const want = new Set(wanted), out = {};
    for (let p = 0; p < cdSize && want.size;) {
      if (cd.readUInt32LE(p) !== 0x02014b50) break;
      const method = cd.readUInt16LE(p + 10), csize = cd.readUInt32LE(p + 20);
      const nlen = cd.readUInt16LE(p + 28), xlen = cd.readUInt16LE(p + 30), clen = cd.readUInt16LE(p + 32);
      const lho = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nlen);
      p += 46 + nlen + xlen + clen;
      if (!want.has(name)) continue;
      want.delete(name);
      const lh = Buffer.alloc(30);
      fs.readSync(fd, lh, 0, 30, lho);
      const dataOff = lho + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
      const data = Buffer.alloc(csize);
      fs.readSync(fd, data, 0, csize, dataOff);
      out[name] = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data) : null;
    }
    return out;
  } finally { fs.closeSync(fd); }
}

let cache = null;
// names: paths under assets/minecraft/textures/ (e.g. "item/bell.png")
function loadTextures(names) {
  const found = cache?.jarInfo ?? findJar();
  if (!found) return { source: null, textures: {} };
  if (!cache || cache.jarInfo.jar !== found.jar) cache = { jarInfo: found, data: {} };
  const missing = names.filter((n) => !(n in cache.data));
  if (missing.length) {
    const got = readZipEntries(found.jar, missing.map((n) => 'assets/minecraft/textures/' + n));
    for (const n of missing) {
      const buf = got['assets/minecraft/textures/' + n];
      cache.data[n] = buf ? 'data:image/png;base64,' + buf.toString('base64') : null;
    }
  }
  const textures = {};
  for (const n of names) if (cache.data[n]) textures[n] = cache.data[n];
  return { source: found.version, textures };
}

module.exports = { loadTextures, findJar };
