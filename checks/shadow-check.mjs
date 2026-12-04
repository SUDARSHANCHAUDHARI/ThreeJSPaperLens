// Shadow check for the magnifying glass (the block between "glass:start" and "glass:end").
//
// The glass is built on layer 0, but the shadow map is filled during the page-layer pass, and r170
// skips a caster that is not on the camera's layers. So `castShadow = true` on the glass itself was
// true, read as correct, and cast nothing. No amount of reading the source text shows that; it only
// shows up when r170's own tests are applied to the real scene graph. So this builds the page's own
// glass block with three.js r170 and runs those tests against it.
//
//   node shadow-check.mjs ../index.html             exit 0
//   node shadow-check.mjs ../index.html --control   exit 1 (the old code: casters on layer 0 only)

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from './vendor/three.module.js';

const [page, ...flags] = process.argv.slice(2);
assert.ok(page, 'usage: node shadow-check.mjs ../index.html [--control]');
const control = flags.includes('--control');
const html = readFileSync(page, 'utf8');

const PAGE = Number(/const PAGE = (\d+)/.exec(html)?.[1]);
assert.ok(Number.isInteger(PAGE) && PAGE > 0, `could not read the PAGE layer from the page, got ${PAGE}`);

const found = html.match(/glass:start[^\n]*\n([\s\S]*?)\n\/\* glass:end/);
assert.ok(found, 'could not find the glass:start / glass:end block in the page');
let src = found[1];

// The control is the code as it stood: the glass carried castShadow itself, with no stand-in.
if (control) {
  const stripped = src.replace(/\/\* The glass casts[\s\S]*?glass\.add\(shadowGlass\);\n/,
    'for (const part of [lensDisc, rim, ferrule, grip, cap]) part.castShadow = true;\n');
  assert.notEqual(stripped, src, 'control: could not find the shadow stand-in to remove');
  src = stripped;
}

// Build the block with real three.js. None of it needs a GL context: the lens material is only
// handed to a mesh, so a bare ShaderMaterial stands in for it and carries the same properties.
// `src` is this repository's own index.html, not input from anywhere else.
let built;
try {
  built = new Function('THREE', 'scene', 'lensMat', 'PAGE',
    `${src}\nreturn { glass, lensDisc, LENS_Z };`)(THREE, new THREE.Scene(), new THREE.ShaderMaterial(), PAGE);
} catch (err) {
  assert.fail(`the glass block did not run: ${err.message}`);
}
const { glass, LENS_Z } = built;
assert.ok(glass && glass.isObject3D, 'the glass block did not build a glass group');
assert.ok(Number.isFinite(LENS_Z) && LENS_Z > 0, `the glass block did not set a LENS_Z, got ${LENS_Z}`);

// r170's own rules, copied out of WebGLShadowMap: which objects it draws into the shadow map, and
// which face of each one it draws. The two asserts below are there so a three.js bump that changes
// either rule fails here rather than quietly dropping the shadow in a browser.
const three = readFileSync(new URL('./vendor/three.module.js', import.meta.url), 'utf8');
assert.ok(three.includes('const visible = object.layers.test( camera.layers );'),
  'three.js no longer culls shadow casters by the camera layers; re-read WebGLShadowMap');
assert.ok(three.includes('result.side = ( material.shadowSide !== null ) ? material.shadowSide : shadowSide[ material.side ];'),
  'three.js no longer flips the side of the depth material; re-read getDepthMaterial');

const FLIPPED = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
const depthSide = (mat) => (mat.shadowSide !== null ? mat.shadowSide : FLIPPED[mat.side]);
function meshes(root, layers, onlyCasters) {
  const out = [];
  root.traverse((o) => {
    if (o.isMesh && o.visible && o.layers.test(layers) && (!onlyCasters || o.castShadow)) out.push(o);
  });
  return out;
}

// The two cameras the draw loop renders with: the page pass, which is also the one shadow pass,
// and then the screen pass.
const pageLayers = new THREE.Layers();
pageLayers.set(PAGE);
const screenLayers = new THREE.Layers();
screenLayers.set(0);

// 1. The glass casts something at all. This is the defect: with the casters on layer 0 and the
//    shadow pass running on the page layer, the list was empty.
const casters = meshes(glass, pageLayers, true);
assert.ok(casters.length >= 5,
  `the glass casts nothing into the page pass: ${casters.length} casters on layer ${PAGE}`);

// 2. Every part of it casts, not just the disc.
const kinds = new Set(casters.map((o) => o.geometry.type));
for (const want of ['CircleGeometry', 'TorusGeometry', 'CylinderGeometry', 'CapsuleGeometry', 'SphereGeometry']) {
  assert.ok(kinds.has(want), `no ${want} caster on the page layer, only: ${[...kinds].sort().join(', ')}`);
}

// 3. The flat lens disc faces the camera, so the depth pass would cull it at BackSide and the one
//    shadow the page is about would vanish.
const disc = casters.find((o) => o.geometry.type === 'CircleGeometry');
assert.equal(depthSide(disc.material), THREE.DoubleSide,
  `the lens disc would be culled in the depth pass: depth side ${depthSide(disc.material)}, needs shadowSide`);

// 4. Nothing that casts into the page pass may draw into the page texture, or the magnified page
//    would have the glass inside it.
for (const o of casters) {
  assert.equal(o.material.colorWrite, false,
    `a page-layer caster (${o.geometry.type}) writes colour, so the glass would show up inside its own magnified page`);
  assert.equal(o.material.depthWrite, false,
    `a page-layer caster (${o.geometry.type}) writes depth, so it would occlude the page`);
}

// 5. The screen pass still draws the real five parts, and none of them is one of the casters.
const parts = meshes(glass, screenLayers, false);
assert.equal(parts.length, 5, `the screen pass should draw the five glass parts, got ${parts.length}`);
for (const o of parts) {
  assert.notEqual(o.material.colorWrite, false, `a glass part the screen pass draws (${o.geometry.type}) writes no colour`);
  assert.ok(!casters.includes(o), `${o.geometry.type} is both drawn on screen and cast from the page layer`);
}

// 6. Each caster sits exactly on the part it stands for, after the moving and resizing the draw
//    loop and resize() do. A clone that keeps its parent's transform would land twice as far out.
glass.position.set(2.4, -1.7, LENS_Z);
glass.scale.setScalar(0.8);
glass.updateMatrixWorld(true);
for (const o of parts) {
  const twins = casters.filter((c) => c.geometry === o.geometry);
  assert.equal(twins.length, 1, `${o.geometry.type} has ${twins.length} casters, expected 1`);
  const a = o.matrixWorld.elements, b = twins[0].matrixWorld.elements;
  const off = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  assert.ok(off < 1e-9, `the ${o.geometry.type} caster does not sit on its glass part, worst element off by ${off}`);
}

console.log(`shadow: ${casters.length} casters on layer ${PAGE}, disc double-sided in depth, none drawn into the page, all tracking the glass: ok`);
