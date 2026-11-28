// Builds web/public/body.bin, the 3D muscle model for the body view, from the
// Z-Anatomy muscular system (CC BY-SA 4.0, https://github.com/LluisV/Z-Anatomy,
// itself based on BodyParts3D by DBCLS). The output is a derivative under the same
// licence; see docs/ASSETS.md. Run from web/: node scripts/build_body.mjs
//
// Each app muscle group becomes one mesh (both sides merged), the other visible
// muscles one neutral mesh; deep muscles, tendon sheaths, bursae and the eyes,
// larynx and pelvic floor are dropped. Meshes are simplified with meshoptimizer.
//
// File layout: u32 header length, JSON header, padding to 4 bytes, then per group
// Int16 positions (quantized to the header's bounding box, padded to 4) and Uint16
// or Uint32 indices.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const COMMIT = '4ef7d59f4a2cc002f65ebd2bbb395ae4df3a5faf';
const URL = `https://raw.githubusercontent.com/LluisV/Z-Anatomy/${COMMIT}/Resources/Models/FBX/MuscularSystem100.fbx`;
const SHA256 = '4c19df534d5d84aabbce08604306aa0485b43e8a2483c72a95b569e1dfea2279';
const CACHE = 'scripts/.cache/MuscularSystem100.fbx';

// Z-Anatomy object names (side suffix and brackets removed) to app muscle groups.
export const GROUPS = [
  ['chest', /pectoralis_major/i],
  ['front_delts', /^Clavicular_part_of_deltoid/],
  ['side_delts', /^Acromial_part_of_deltoid/],
  ['rear_delts', /spinal_part_of_deltoid/],
  ['lats', /^Latissimus_dorsi/],
  ['upper_back', /trapezius|^Rhomboid|^Teres_major|^Teres_minor|^Infraspinatus/],
  ['biceps', /biceps_brachii|^Brachialis_muscle/],
  ['triceps', /triceps_brachii|^Anconeus/],
  ['forearms', /^Brachioradialis|carpi|^Palmaris_longus|pronator_teres|digitorum_superficialis|^Extensor_digitorum$|^Extensor_digiti_minimi|^Abductor_pollicis_longus|^Extensor_pollicis_brevis/],
  ['abs', /^Rectus_abdominis|^External_abdominal_oblique|^Pyramidalis/],
  ['lower_back', /^Iliocostalis|^Longissimus_thoracis|^Spinalis_thoracis/],
  ['glutes', /^Gluteus_maximus|^Gluteus_medius/],
  ['quads', /^Rectus_femoris|^Vastus_lateralis|^Vastus_medialis/],
  ['hamstrings', /biceps_femoris|^Semitendinosus|^Semimembranosus/],
  ['adductors', /^Adductor_longus|^Adductor_brevis|^Adductor_magnus|^Gracilis|^Pectineus/],
  ['calves', /gastrocnemius|^Soleus/],
];
const DROP = /bursa|sheath|fascia|septum|Transversalis|ligament|Iliopectineal|pterygoid|Platysma|Cross_Section|retinacul|tarsus|_rectus_muscle|oblique_muscle$|Trochlea|palpebrae|tendinous_ring|arytenoid|cricothyroid|thyro|vocalis|epiglott|pharyn|glossus|palat|uvul|sphincter|occygeus|Pubo|levator_ani|intercostal|Transversus|Internal_abdominal|Multifidus|otatores|Interspinal|ntertransvers|Psoas|Iliacus|bturator|emellus|Quadratus_femoris|Piriformis|Pectoralis_minor|Tibialis_posterior|Popliteus|Vastus_intermedius|Gluteus_minimus|Diaphragm|ubcostal|Levatores|Semispinalis|Serratus_posterior|umbrical|nterosse|Rotator|Quadratus_lumborum|Quadratus_plantae|Flexor_digitorum_profundus|Flexor_pollicis_longus|Pronator_quadratus|Supinator|Extensor_indicis|Subclavius|Subscapularis|capitis|colli|Longus|Scalen|hyoid|Digastric|Stylo|Geniohyoid|Mylohyoid|Flexor_hallucis_longus|Flexor_digitorum_longus|Coracobrachialis|Plantaris|Supraspinatus|Ischiocavernosus|Bulbospongiosus|perine|Cremaster|tongue|stapedius|tympani|auricular|Auricular/i;

function load() {
  if (!existsSync(CACHE)) {
    mkdirSync('scripts/.cache', { recursive: true });
    throw new Error(`Download ${URL} to web/${CACHE} first (curl -L -o ${CACHE} ${URL}).`);
  }
  const buf = readFileSync(CACHE);
  const sum = createHash('sha256').update(buf).digest('hex');
  if (sum !== SHA256) throw new Error(`${CACHE}: unexpected sha256 ${sum}`);
  return new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
}

export function groupOf(name) {
  const n = name.replace(/[()]/g, '').replace(/(muscle|[a-z_])[lr]$/, (m, a) => a);
  if (DROP.test(n) && !/^Palmar_aponeurosis|^Plantar_aponeurosis/.test(n)) return null;
  for (const [g, re] of GROUPS) if (re.test(n)) return g;
  return 'other';
}

async function main() {
  globalThis.self ??= globalThis;
  const root = load();
  root.updateMatrixWorld(true);
  await MeshoptSimplifier.ready;
  const meshes = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.position?.count) return;
    const g = groupOf(o.name);
    if (!g) return;
    let geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (k !== 'position') geo.deleteAttribute(k);
    geo = mergeVertices(geo, 1e-4);
    geo.computeBoundingBox();
    meshes.push({ g, name: o.name, geo });
  });
  // One absolute error for every mesh, as a share of the body height, so detail is even.
  const lo = Math.min(...meshes.map((m) => m.geo.boundingBox.min.y)), hi = Math.max(...meshes.map((m) => m.geo.boundingBox.max.y));
  const err = { group: 0.0004 * (hi - lo), other: 0.001 * (hi - lo) };
  const parts = new Map(); // group -> list of { pos: Float32Array, idx: Uint32Array }
  const names = new Map();
  for (const { g, name, geo } of meshes) {
    const pos = new Float32Array(geo.attributes.position.array);
    const idx = new Uint32Array(geo.index.array);
    const [out] = MeshoptSimplifier.simplify(idx, pos, 3, 36, g === 'other' ? err.other : err.group, ['Prune', 'ErrorAbsolute']);
    parts.set(g, [...(parts.get(g) ?? []), { pos, idx: out }]);
    names.set(g, [...(names.get(g) ?? []), name]);
  }
  console.log('height', (hi - lo).toFixed(3), 'axis y');
  // merge parts per group, keeping only referenced vertices
  const groups = [];
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const [g, list] of parts) {
    const P = [], I = [];
    for (const { pos, idx } of list) {
      const remap = new Map();
      for (const v of idx) {
        if (!remap.has(v)) { remap.set(v, P.length / 3); P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); }
        I.push(remap.get(v));
      }
    }
    for (let i = 0; i < P.length; i++) { min[i % 3] = Math.min(min[i % 3], P[i]); max[i % 3] = Math.max(max[i % 3], P[i]); }
    groups.push({ id: g, P, I });
  }
  const header = { source: 'Z-Anatomy (CC BY-SA 4.0), based on BodyParts3D (DBCLS)', min, max, groups: groups.map((g) => ({ id: g.id, v: g.P.length / 3, i: g.I.length })) };
  const json = Buffer.from(JSON.stringify(header));
  const chunks = [];
  const pad = (n) => (4 - (n % 4)) % 4;
  const head = Buffer.alloc(4); head.writeUInt32LE(json.length);
  chunks.push(head, json, Buffer.alloc(pad(json.length)));
  for (const g of groups) {
    const q = new Int16Array(g.P.length);
    for (let i = 0; i < g.P.length; i++) q[i] = Math.round(((g.P[i] - min[i % 3]) / (max[i % 3] - min[i % 3])) * 65535 - 32768);
    chunks.push(Buffer.from(q.buffer), Buffer.alloc(pad(q.byteLength)));
    const ind = g.P.length / 3 > 65535 ? new Uint32Array(g.I) : new Uint16Array(g.I);
    chunks.push(Buffer.from(ind.buffer), Buffer.alloc(pad(ind.byteLength)));
  }
  const out = Buffer.concat(chunks);
  writeFileSync('public/body.bin', out);
  for (const g of groups) console.log(g.id.padEnd(12), String(g.I.length / 3).padStart(7), 'triangles', process.argv.includes('-v') ? names.get(g.id).join(' ') : '');
  console.log(`public/body.bin: ${(out.length / 1024).toFixed(0)} KB, ${groups.reduce((a, g) => a + g.I.length / 3, 0)} triangles`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
