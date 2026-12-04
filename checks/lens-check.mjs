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

// 5. The glass lands under the pointer. `view` is measured at the page (z = 0, CAM_Z away), but the
//    glass sits at LENS_Z, where the view is narrower, so the page's width is the wrong scale for it:
//    using it put the glass 1 / LENS_VIEW = 12.4% further from the centre than the cursor. Projected
//    with the real camera, the glass centre must land on the pointer's own screen fraction.
{
  const num = (re, what) => { const m = src.match(re); assert.ok(m, `${what} not found in the page`); return Number(m[1]); };
  const CAM_Z = num(/const CAM_Z = ([\d.]+);/, 'CAM_Z');
  const LENS_Z = num(/const LENS_Z = ([\d.]+);/, 'LENS_Z');
  const FOV = num(/new THREE\.PerspectiveCamera\(([\d.]+),/, 'the camera fov');
  const PAGE_FILL = num(/const PAGE_FILL = ([\d.]+)/, 'PAGE_FILL');
  assert.ok(PAGE_FILL > 0, 'PAGE_FILL should be positive');
  // The page's own scale line, so a change there fails here rather than drifting silently.
  const scaleLine = /const x = pos\.x \* view\.w \* LENS_VIEW, y = pos\.y \* view\.h \* LENS_VIEW;/.test(src);
  const LENS_VIEW_CONTROL = process.argv.includes('--control-aim');
  assert.ok(scaleLine || LENS_VIEW_CONTROL, 'the glass position no longer scales by LENS_VIEW; re-derive check 5');
  const LENS_VIEW = LENS_VIEW_CONTROL ? 1 : (CAM_Z - LENS_Z) / CAM_Z;

  const cam = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 100);
  cam.position.set(0, 0, CAM_Z);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  const vh = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * CAM_Z;
  const view = { w: vh * cam.aspect, h: vh };
  const v = new THREE.Vector3();
  let worst = 0;
  for (const fx of [-0.45, -0.2, 0, 0.3, 0.48]) {
    for (const fy of [-0.45, -0.1, 0, 0.25, 0.48]) {
      v.set(fx * view.w * LENS_VIEW, fy * view.h * LENS_VIEW, LENS_Z).project(cam);
      // The pointer fraction the page computes: clientX / innerWidth - 0.5, so screen x = fx + 0.5.
      worst = Math.max(worst, Math.abs((v.x * 0.5 + 0.5) - (fx + 0.5)), Math.abs((v.y * 0.5 + 0.5) - (fy + 0.5)));
    }
  }
  assert.ok(worst < 1e-6, `the glass lands ${(worst * 100).toFixed(2)}% of the screen away from the pointer`);
  console.log(`aim ok: the glass centre projects onto the pointer at 25 positions, worst error ${worst.toExponential(1)} of the screen (LENS_VIEW ${LENS_VIEW.toFixed(4)})`);
}

// 6. rtPage is supersampled. The lens samples rtPage in screen space and divides the offset by the
//    zoom, so at zoom z one source texel covers z screen pixels: at screen resolution, magnified
//    print is soft. The high-resolution pageCanvas does not help, because the lens never samples it.
//    This check reads the page's own factor and holds it between useful and affordable.
{
  const m = src.match(/const pageSS = Math\.max\(1, Math\.min\(([\d.]+), MAX_RT \/ Math\.max\(w \* DPR, h \* DPR\)\)\);/);
  assert.ok(m, 'the pageSS supersample factor was not found in resize(); the lens would sample rtPage at screen resolution');
  const capFactor = Number(m[1]);
  const MAX_RT = Number(src.match(/const MAX_RT = (\d+);/)[1]);
  assert.ok(src.includes('rtPage.setSize(Math.floor(w * DPR * pageSS), Math.floor(h * DPR * pageSS));'), 'rtPage no longer uses pageSS');
  assert.ok(capFactor > 1 && capFactor <= 2, `pageSS cap ${capFactor} should be above 1 (or it does nothing) and at most 2 (cost is its square)`);
  const zoomMax = Number(src.match(/clamp\(Math\.round\(z \* 10\) \/ 10, [\d.]+, ([\d.]+)\)/)[1]);
  const rows = [];
  for (const [w, h, dpr] of [[390, 844, 3], [768, 1024, 2], [1440, 900, 2], [2560, 1440, 2], [5120, 2880, 2]]) {
    const DPR = Math.min(dpr, 2);
    const screenLong = Math.max(w, h) * DPR;
    const ss = Math.max(1, Math.min(capFactor, MAX_RT / screenLong));
    const long = Math.floor(screenLong * ss);
    // MAX_RT caps the supersample; it never shrinks the target below screen resolution, because that
    // would soften the whole view to sharpen the magnified patch. So on a screen already past MAX_RT
    // the factor is 1 and the target is the screen's own size -- no worse than before this change.
    assert.ok(long <= Math.max(screenLong, MAX_RT) + 1, `${w}x${h} dpr ${dpr}: rtPage's long side ${long} beats both MAX_RT ${MAX_RT} and the screen's ${screenLong}`);
    assert.ok(ss >= 1, `${w}x${h} dpr ${dpr}: supersample ${ss} would sample the page below screen resolution`);
    // A screen with room for the full factor must get it.
    if (screenLong * capFactor <= MAX_RT) assert.equal(ss, capFactor, `${w}x${h} dpr ${dpr} has room for ${capFactor}x but got ${ss}`);
    rows.push({ what: `${w}x${h}@${dpr}`, ss, long, texels: zoomMax / ss });
  }
  const gained = rows.filter((r) => r.ss > 1.4);
  assert.ok(gained.length >= 3, `only ${gained.length} of ${rows.length} screen shapes get a useful supersample`);
  const best = rows.reduce((a, b) => (a.texels < b.texels ? a : b));
  assert.ok(best.texels < zoomMax / 1.4, 'rtPage is not meaningfully supersampled anywhere: magnified print stays screen resolution');
  console.log(`page target ok: ${rows.map((r) => `${r.what} ${r.ss.toFixed(2)}x->${r.long}px`).join(', ')}; at ${zoomMax}x zoom one texel covers ${best.texels.toFixed(2)}-${Math.max(...rows.map((r) => r.texels)).toFixed(2)} screen pixels (was ${zoomMax} everywhere)`);
}

// 7. The paper's brightness does not change when the HDR arrives. Until then scene.environment is
//    null and the paper has only the lamp, so the page used to open at a quarter brightness and jump.
//    An AmbientLight stands in and crossfades out as scene.environmentIntensity fades in; three.js
//    adds an AmbientLight straight to irradiance and scales the environment's by environmentIntensity,
//    so with ENV_FILL set to the photo's own irradiance the sum is flat the whole way through.
{
  const control = process.argv.includes('--control-fade');
  const fillM = src.match(/const ENV_FILL = ([\d.]+) \* Math\.PI;/);
  assert.ok(fillM || control, 'ENV_FILL not found: the page would open dark and pop when the HDR lands');
  assert.ok(src.includes('scene.environmentIntensity = envFade;') || control, 'the environment no longer fades in');
  assert.ok(src.includes('fill.intensity = ENV_FILL * (1 - envFade);') || control, 'the stand-in ambient no longer fades out');
  assert.ok(/environmentIntensity = 0;/.test(src) || control, 'the environment must start at 0 for the crossfade to have anywhere to go');
  const ENV_FILL = control ? 0 : Number(fillM[1]) * Math.PI;
  const lamp = keyI * Math.max(LAMP.z, 0);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= 20; i++) {
    const f = i / 20;
    // three.js: irradiance = ambient + environment * environmentIntensity + directional, then /PI.
    const shownAt = ((ENV_FILL * (1 - f) + E * f) + lamp) / Math.PI * exposure;
    lo = Math.min(lo, shownAt);
    hi = Math.max(hi, shownAt);
  }
  const swing = (hi - lo) / hi;
  assert.ok(swing < 0.02, `the paper's brightness swings ${(swing * 100).toFixed(1)}% across the HDR crossfade (${lo.toFixed(3)} to ${hi.toFixed(3)}): visible as a pop`);
  assert.ok(lo > 0.9 && hi < 1.1, `brightness ${lo.toFixed(3)}-${hi.toFixed(3)} during the fade is off the approved tone of about 1`);
  console.log(`env fade ok: paper stays ${lo.toFixed(3)}-${hi.toFixed(3)} (${(swing * 100).toFixed(2)}% swing) from no HDR to full, ENV_FILL ${ENV_FILL.toFixed(3)} against the photo's measured ${E.toFixed(3)}`);
}

console.log('paperlens lens-check: all passed');
