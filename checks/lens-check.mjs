// Known-answer checks for index.html: cuts the page's own lampInWorld and focusOffset and its light constants
// out of the file and runs them with three.js r170.
//   1. three.js still negates environmentRotation before the lookup (the page's envLookup copies that).
//   2. With the page's ENV_ROT the photo's ceiling (y up) lands above the desk (world +z), and the lamp lands at
//      (-0.4433, 0.5093, 0.7376): upper left, 47.5° up, worked out by hand from Rz(-90°)·Rx(90°).
//   3. focusOffset matches a three.js ray from the lens centre along the light, hitting the paper (z = 0).
//   4. The paper's light (photo irradiance facing +z plus the lamp) times the exposure is about 1, the approved tone.
// Usage, from checks/: node lens-check.mjs ../index.html ../textures/poly_haven_studio_1k.hdr.b64.txt [--control]
// --control flips ENV_ROT.x, which puts the room's ceiling under the desk, and must fail.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from './vendor/three.module.js';
import { RGBELoader } from './vendor/RGBELoader.js';

const [pagePath, hdrPath] = process.argv.slice(2);
let src = readFileSync(pagePath, 'utf8');
if (process.argv.includes('--control')) src = src.replace('new THREE.Euler(Math.PI / 2,', 'new THREE.Euler(-Math.PI / 2,');
const cut = (re, what) => { const m = src.match(re); assert.ok(m, `${what} not found in the page`); return m[0]; };
const code = [
  cut(/const ENV_ROT = [^\n]+\n/, 'ENV_ROT'),
  cut(/const envLookup = [^\n]+\n/, 'envLookup'),
  cut(/function lampInWorld\([\s\S]*?\n}\n/, 'lampInWorld'),
  cut(/function focusOffset\([\s\S]*?\n}\n/, 'focusOffset'),
  cut(/const LAMP_PHOTO = [^\n]+\n/, 'LAMP_PHOTO'),
  cut(/const LAMP = [^\n]+\n/, 'LAMP'),
].join('');
const { envLookup, lampInWorld, focusOffset, LAMP } =
  new Function('THREE', `${code}; return { envLookup, lampInWorld, focusOffset, LAMP };`)(THREE);
const exposure = Number(cut(/toneMappingExposure = ([\d.]+)/, 'toneMappingExposure').split('= ')[1]);
const keyI = Number(cut(/new THREE\.DirectionalLight\(0x[0-9a-f]+, ([\d.]+)\)/, 'key light').match(/, ([\d.]+)\)/)[1]);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const vNear = (a, b, tol, what) => assert.ok(a.distanceTo(b) <= tol, `${what}: got ${a.toArray().map((x) => x.toFixed(4))}, expected ${b.toArray().map((x) => x.toFixed(4))}`);

// 1
const three = readFileSync(new URL('./vendor/three.module.js', import.meta.url), 'utf8');
assert.ok(three.includes('_e1.x *= - 1; _e1.y *= - 1; _e1.z *= - 1;'), 'three.js no longer negates envMapRotation');

// 2
vNear(lampInWorld(new THREE.Vector3(0, 1, 0), envLookup), new THREE.Vector3(0, 0, 1), 1e-9, 'photo ceiling in world');
vNear(LAMP, new THREE.Vector3(-0.4433, 0.5093, 0.7376).normalize(), 1e-4, 'lamp in world');
vNear(new THREE.Vector3().copy(LAMP).applyMatrix4(envLookup), new THREE.Vector3(-0.5093, 0.7376, 0.4433).normalize(), 1e-4, 'lamp looked up in the photo');

// 3
for (const [L, h] of [[LAMP, 1.1], [new THREE.Vector3(1, 0, 1).normalize(), 1], [new THREE.Vector3(0, 0, 1), 2]]) {
  const hit = new THREE.Ray(new THREE.Vector3(0, 0, h), L.clone().negate()).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3());
  const f = focusOffset(L, h);
  assert.ok(near(f.x, hit.x, 1e-9) && near(f.y, hit.y, 1e-9), `focusOffset ${f.toArray()} vs ray ${hit.toArray()}`);
}
const f45 = focusOffset(new THREE.Vector3(1, 0, 1).normalize(), 1);
assert.ok(near(f45.x, -1, 1e-12) && near(f45.y, 0, 1e-12), 'light at 45° from +x should land 1 unit towards -x');

// 4: cosine-weighted mean of the photo about the paper's normal, as three.js's diffuse IBL approximates it.
const bytes = Buffer.from(readFileSync(hdrPath, 'utf8'), 'base64');
const tex = new RGBELoader().setDataType(THREE.FloatType).parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const { width: W, height: H, data } = tex;
const n = new THREE.Vector3(0, 0, 1).applyMatrix4(envLookup);   // the paper's normal, in the photo
let E = 0;
for (let y = 0; y < H; y++) {
  const lat = (0.5 - (y + 0.5) / H) * Math.PI, dw = Math.cos(lat) * (Math.PI / H) * (2 * Math.PI / W);
  for (let x = 0; x < W; x++) {
    const phi = ((x + 0.5) / W - 0.5) * 2 * Math.PI;
    const c = Math.cos(lat) * Math.cos(phi) * n.x + Math.sin(lat) * n.y + Math.cos(lat) * Math.sin(phi) * n.z;
    if (c > 0) { const i = (y * W + x) * 4; E += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) * c * dw; }
  }
}
const lit = E / Math.PI + keyI * Math.max(LAMP.z, 0) / Math.PI;
const shown = lit * exposure;
assert.ok(shown > 0.9 && shown < 1.1, `paper light × exposure = ${shown.toFixed(3)}, expected about 1`);

console.log(`lamp in world ${LAMP.toArray().map((x) => x.toFixed(4)).join(', ')}; focus offset at LENS_Z 1.1: ${focusOffset(LAMP, 1.1).toArray().map((x) => x.toFixed(3)).join(', ')}`);
console.log(`paper: photo ${(E / Math.PI).toFixed(3)} + lamp ${(keyI * LAMP.z / Math.PI).toFixed(3)} = ${lit.toFixed(3)}, × exposure ${exposure} = ${shown.toFixed(3)}; in the lens's shadow ${(E / Math.PI * exposure).toFixed(3)}`);
console.log('paperlens lens-check: all passed');
