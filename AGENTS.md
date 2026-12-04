# ThreeJSPaperLens Repository Instructions

## Scope

ThreeJSPaperLens is a single static page, `index.html`, with no build step. Its runtime is three.js r170 (ES modules from jsDelivr through an import map, pinned to an exact version) and Google Fonts. Do not add a framework, bundler, backend or analytics unless the project owner explicitly asks.

## Behavior contracts

- The newspaper is drawn into a canvas at about twice the screen's pixels (capped at 4096 wide). That is the detail `rtPage` resamples; on its own it does nothing for magnification, because **the lens samples `rtPage`, never `pageCanvas`**. Do not write that this canvas keeps magnified print sharp — it does not, and that claim stood in the code until 2026-12-04. No text may be drawn outside the page.
- `rtPage` is supersampled by `pageSS` (2× linear), capped so the supersample does not push its long side past `MAX_RT` (4096), and never below screen resolution. The lens samples it in screen space and divides by the zoom, so without this a source texel is stretched over up to 4.5 screen pixels. A screen already past 4096 gets no supersample.
- Type is only painted once the newspaper's faces are ready, or `FONT_WAIT` (3 s) has passed; until then `paintPaper` lays down blank newsprint. Painting in a fallback and repainting reflowed every column in front of the reader.
- The paper's brightness does not change when the HDR arrives: an `AmbientLight` of `ENV_FILL` stands in for the photo's diffuse light and crossfades out over `ENV_FADE` as `scene.environmentIntensity` fades in, with `uEnvOn` on the same ramp. `ENV_FILL` is the photo's own irradiance (0.891 × π); without it the page opened at 0.239 against a final 0.997 and jumped. Instant under `prefers-reduced-motion`.
- The glass follows the pointer exactly: `view` is measured at the page (z = 0) but the glass sits at `LENS_Z`, so its position scales by `LENS_VIEW` = (`CAM_Z` − `LENS_Z`) / `CAM_Z`. Without it the glass sat 12.4% further from the centre than the cursor. `LENS_VIEW` must stay **outside** the `glass:start`/`glass:end` markers, because `shadow-check.mjs` runs that block alone, where `CAM_Z` does not exist.
- A tap moves the glass: `pointerdown` aims as well as `pointermove`, which on touch only fires once the pointer is already down.
- The camera's matrices are updated in `resize()`, because the lens maths projects points before the first render. The page covers `PAGE_FILL` (0.92) of the view, so a point on the page's right edge projects to screen x = 0.92.
- Each frame updates the shadow map once, renders the page layer into the render target, then the full scene to the screen. The key light is on the page layer too, or the page pass loses the lamp and the shadow.
- The glass does not cast its own shadow. Because the one shadow pass runs with the camera on the page layer and r170 skips casters that are not on the camera's layers, a clone of the glass group sits on the page layer and carries `castShadow`, with `colorWrite: false, depthWrite: false` so it draws nothing, and `shadowSide: THREE.DoubleSide` so the flat lens disc is not culled in the depth pass. It is a child of the glass group, so it follows every move and resize; its own transform must stay identity. Keep the `glass:start` / `glass:end` markers around that block.
- Light comes from `textures/poly_haven_studio_1k.hdr.b64.txt` (Poly Haven, CC0): the page fetches the base64 text, decodes it, loads it with `RGBELoader` from a blob URL, and sets it as `scene.environment` with `EquirectangularReflectionMapping`. The same texture feeds the lens shader's reflection. Do not go back to `RoomEnvironment`.
- `ENV_ROT` puts the photo's ceiling above the desk (world +z) and its brightest lamp upper left. `envLookup` copies three.js r170's negated `environmentRotation`, and the lens shader uses it, so the glass reflects the same room the scene is lit by. The key light sits at `lampInWorld(LAMP_PHOTO, envLookup)`; the caustic spot sits at `focusOffset(LAMP, LENS_Z)` from the lens centre.
- The desk uses `textures/wood_table_worn_diff_2k.jpg` (sRGB), `textures/wood_table_worn_nor_gl_1k.jpg` and `textures/wood_table_worn_rough_1k.jpg` (both linear). `textures/` holds exactly these four files. The paper grain is still painted in the canvas; a photo paper texture needs the owner's ok.
- Magnification stays between 1.4× and 4.5×.
- `prefers-reduced-motion` stops the idle drift and the easing.
- When WebGL is unavailable, the page shows the `#nogl` message instead of a blank screen.
- This is one of six ThreeJS glass pieces. Keep its light newsprint, editorial look distinct from the others.

## Verification

Syntax-check the module script before committing:

```sh
awk '/<script type="module">/{f=1;next}/<\/script>/{f=0}f' index.html > /tmp/paperlens-check.mjs && node --check /tmp/paperlens-check.mjs
```

Fetch the check dependencies into `checks/vendor/` (ignored by Git), from the repository root:

```sh
mkdir -p checks/vendor && curl -sSfo checks/vendor/three.module.js https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js
curl -sSf https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/RGBELoader.js | sed "s|from 'three'|from './three.module.js'|" > checks/vendor/RGBELoader.js
curl -sSfo checks/vendor/poly_haven_studio_1k.hdr https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/poly_haven_studio_1k.hdr
```

Then run each check and its control from `checks/`:

```sh
cd checks
node hdr-check.mjs ../textures/poly_haven_studio_1k.hdr.b64.txt vendor/poly_haven_studio_1k.hdr   # exit 0: byte-identical, lamp at -0.5093, 0.7376, 0.4433
node hdr-check.mjs ../textures/poly_haven_studio_1k.hdr.b64.txt ../textures/poly_haven_studio_1k.hdr.b64.txt   # control, exit 1: wrong original
node lens-check.mjs ../index.html ../textures/poly_haven_studio_1k.hdr.b64.txt             # exit 0
node lens-check.mjs ../index.html ../textures/poly_haven_studio_1k.hdr.b64.txt --control   # control, exit 1: ENV_ROT.x flipped, ceiling under the desk
node lens-check.mjs ../index.html ../textures/poly_haven_studio_1k.hdr.b64.txt --control-aim    # control, exit 1: LENS_VIEW dropped, the glass drifts off the cursor
node lens-check.mjs ../index.html ../textures/poly_haven_studio_1k.hdr.b64.txt --control-fade   # control, exit 1: no stand-in ambient, the paper jumps 76% when the HDR lands
node shadow-check.mjs ../index.html             # exit 0: five casters on the page layer, disc double-sided in depth, none drawn into the page, all tracking the glass
node shadow-check.mjs ../index.html --control   # control, exit 1: the old code, casters on layer 0 only
```

`shadow-check.mjs` builds the page's own glass block, taken from between the `glass:start` and
`glass:end` markers, with three.js r170 and applies r170's shadow-caster and depth-side rules to the
real scene graph. It needs no GL context. Keep those two markers.

A shader error only appears in the browser console, so serve the folder (`python3 -m http.server -b 127.0.0.1`) and ask the owner to confirm the render. The bind address is not optional: `http.server` listens on every interface by default and serves dot-directories, so without it anyone on the same network can read the whole repository folder, generated local state and caches included. Do not use browser automation, screenshots, recordings or traces unless the project owner explicitly authorizes that exact action in the current request.

## Repository safety

- Use `SUDARSHANCHAUDHARI <sunny.sudarshan@gmail.com>` for Git operations.
- Stage files explicitly; do not use `git add .`.
- Never commit `.env*`, credentials, private keys, host-local state, or generated caches.
- This repository is **public**: the project owner approved public visibility on 2026-12-04. Everything committed here is world-readable, so never add anything that should not be.
- Do not add GitHub Actions workflows.

## Open code-review findings (2026-11-12)

Found by reading the code on 2026-11-12; nothing has been fixed. Parked until the owner finishes his manual test. Fix only what he confirms on screen. "Verified" means checked in the code and r170 source; the rest are reviewer findings or suspicions not yet seen in a browser.

- ~~High (verified): the glass never casts a shadow. Shadows render once per frame during the PAGE-layer pass (`renderer.shadowMap.needsUpdate = true` then `cam.layers.set(PAGE)`), r170 skips casters not on the camera's layers, and the lens/rim/handle are on layer 0 only.~~ **Fixed 2026-12-04.** A shadow-only clone of the glass group on the PAGE layer casts in its place; the glass itself no longer claims `castShadow`. Covered by `checks/shadow-check.mjs`, which applies r170's own rules to the built scene graph.
- ~~Medium: magnified print is a stretched screen-resolution `rtPage`, so it goes soft at 2.4-4.5x; the "stays sharp" comment is false.~~ **Fixed 2026-12-04**, partly. The comment was false and is gone: the lens samples `rtPage`, never the high-resolution `pageCanvas`. `rtPage` is now supersampled 2× where the pixel budget allows, which takes a texel at 4.5× zoom from 4.5 screen pixels down to 2.25 on a phone or laptop. It is **not fully fixed on a 1440p-or-larger retina display**, where the screen alone is past `MAX_RT` and the factor falls to 1: sharp at 4.5× everywhere would need 20× the screen's pixels in a pass that runs every frame. Measured across five screen shapes by check 6 in `checks/lens-check.mjs`.
- ~~Low: the glass lands about 12% further out than the hidden cursor (pointer mapped to z=0, glass at z=1.1); a tap on a phone does not move it.~~ **Fixed 2026-12-04.** 12.4% confirmed by arithmetic, (CAM_Z − LENS_Z) / CAM_Z = 0.89. The position scales by `LENS_VIEW`, and `pointerdown` aims as well as `pointermove`. Check 5 in `lens-check.mjs` projects the glass centre with the real camera at 25 pointer positions; `--control-aim` restores the old mapping and fails.
- Flicker: ~~page starts dark and pops bright when the HDR arrives~~ **(fixed 2026-12-04:** measured as 0.239 → 0.997, a 76% jump; an `ENV_FILL` ambient crossfades out as the environment fades in, holding the paper at 0.997 ± 0.03% the whole way. Check 7, `--control-fade`.**)**; ~~text reflows once on font load~~ **(fixed 2026-12-04:** type waits for the faces, or `FONT_WAIT`.**)**; magnified edges shimmer — still open, and still needs a browser: the supersample above should reduce it, but no check here rasterises a pixel.
- ~~Low: `RGBELoader().load` has no onError, so a failed HDR shows no message and the blob URL is never revoked.~~ **Fixed 2026-12-04.** `load` has an onError that revokes the blob URL and logs; the surrounding `fetch().catch` cannot see a loader failure.
