# ThreeJSPaperLens

**Live demo:** https://paperlens-three.sudarshantechlabs.com

![License: MIT](https://img.shields.io/badge/license-MIT-green) ![three.js r170](https://img.shields.io/badge/three.js-r170-black) ![WebGL](https://img.shields.io/badge/platform-WebGL-blue)

> A brass magnifying glass that follows your pointer across a newspaper in tiny print, rendered live with three.js.

ThreeJSPaperLens is a single-page WebGL piece. A full newspaper page, with a blackletter masthead, a lead story, a halftone photo and an In Brief column, lies on a worn wooden desk and is set too small to read. Move the magnifying glass over it and the words grow, bend at the rim and pick up thin colour fringes, while the glass throws a soft shadow and a bright focused spot onto the paper.

## Screenshots

![ThreeJSPaperLens screenshot 1](screenshots/screenshot-1.jpg)
![ThreeJSPaperLens screenshot 2](screenshots/screenshot-2.jpg)
![ThreeJSPaperLens screenshot 3](screenshots/screenshot-3.jpg)
![ThreeJSPaperLens screenshot 4](screenshots/screenshot-4.jpg)
![ThreeJSPaperLens screenshot 5](screenshots/screenshot-5.jpg)

## Overview

Part of the ThreeJS series of glass studies (GlassGarden, TorusDrift, LiquidGlass, PrismSplit, IceStack, PaperLens). PaperLens is the light, editorial one: the lens is a screen-space shader that reads the page from a render target, so magnification, edge distortion and colour fringes are exact and controllable. The newspaper's lead story is about the magnifying glass itself.

## Features

- A newspaper page drawn in the browser: masthead, dateline, justified columns, a halftone photo with caption, and an In Brief column. Five columns on wide screens, two on tall ones.
- The page lies on a photographed worn wooden desk and covers 92% of the view, so the desk shows round its edges.
- Lit by a real place: a 360° HDR photo of a bright studio with big windows and ceiling lamps. It lights the paper, the desk and the brass, and its lamps and windows are what the glass and the rim reflect.
- A magnifying glass with a brass rim and a wooden handle.
- The lens enlarges the page under it, stretches the outer zone more than the centre, and splits colours slightly at the rim, as a simple glass lens does.
- A real shadow of the glass and handle on the paper, cast from the photo's brightest lamp, with a bright caustic spot inside it where the lens focuses that lamp.
- Magnification from 1.4× to 4.5×, with the mouse wheel or the − and + buttons.
- After 4 seconds without input, the glass drifts slowly over the headline and the lead story.
- Reduced-motion support: with `prefers-reduced-motion`, the glass follows the pointer directly and does not drift.
- A plain message instead of a blank screen when WebGL is not available.

## Usage

```sh
git clone https://github.com/SUDARSHANCHAUDHARI/ThreeJSPaperLens.git
cd ThreeJSPaperLens
python3 -m http.server -b 127.0.0.1 8080
# open http://127.0.0.1:8080
```

Requirements: a current browser with WebGL 2, an internet connection, and a static server such as the one above. The page fetches its HDR light from `textures/`, which browsers block for a file opened straight from disk. three.js and the fonts load from a CDN.

## How It Works

- **Page.** A canvas, sized at about twice the screen's pixels (up to 4096 wide, or 8192 on a screen wider than that), painted with the newspaper (the paper's fibre speckle is still painted) and used as a texture on a matte `MeshStandardMaterial` plane covering 92% of the view. It is repainted after the web fonts load.
- **Desk.** A plane with Poly Haven "Wood Table Worn" colour, normal (OpenGL) and roughness maps from `textures/`; one 55 cm tile spans about 9.2 units, next to a page about 57 cm wide.
- **Light.** `textures/poly_haven_studio_1k.hdr.b64.txt` is the Poly Haven "Poly Haven Studio" HDR, stored as base64 text. The page decodes it, hands it to `RGBELoader` as a blob URL and sets it as `scene.environment`, turned so the photo's ceiling is above the desk and its brightest lamp is upper left. A `DirectionalLight` from that lamp casts the glass's shadow. `NeutralToneMapping` at exposure 0.85 keeps the approved newsprint tone.
- **Two passes per frame.** The page, desk, caustic and lamp sit on their own camera layer and are rendered into a `WebGLRenderTarget` first, with the camera framed on just the square under the glass; then the whole scene, including the glass, is rendered to the screen. The shadow map is updated once per frame and shared by both passes.
- **Lens.** A disc with a `ShaderMaterial`. For each pixel it samples the page texture around the point directly under the lens, scaled down by the magnification, with extra stretch toward the rim and separate scales for red, green and blue. A domed normal reflects the room photo with glass's Fresnel, and the rim darkens where the glass is thick.

## References

- three.js example: [refraction](https://threejs.org/examples/#webgl_refraction)
- three.js example: [cubemap refraction](https://threejs.org/examples/#webgl_materials_cubemap_refraction)

## Tech Stack

- [three.js](https://threejs.org/) r170, loaded as ES modules from jsDelivr through an import map
- GLSL (WebGL 2)
- HTML and CSS, no framework and no build step
- Fonts: UnifrakturMaguntia, Playfair Display and Source Serif 4 from Google Fonts
- HDRI and textures in `textures/`: [Poly Haven Studio](https://polyhaven.com/a/poly_haven_studio) and [Wood Table Worn](https://polyhaven.com/a/wood_table_worn) from [Poly Haven](https://polyhaven.com/) (CC0)
- Node checks in `checks/` run against three.js r170 (MIT), fetched into `checks/vendor/` and not committed

## Deployment

Served by the shared **threejs-sites** Cloudflare Worker at
**https://paperlens-three.sudarshantechlabs.com**. A push to `main` does not deploy: after a change, redeploy from the `stl-edge` repo.

The Worker adds the security headers from `_headers`. There is no `_redirects`: it is one page with no routes.

**Visit counter.** The same Worker answers `/api/visits` (GET reads, POST adds one). The page counts one visit per browser per day and shows the total in the top-right corner. The count is stored in the shared D1 database `sudarshantechlabs-visits`, bound to the Worker as `DB`, in the row `paperlens`; the table creates itself. On a local server there is no `/api/visits`, so the counter stays hidden. `functions/api/visits.js` is the older Cloudflare Pages version of this endpoint; it is kept in the repo but not deployed.

## License

MIT © 2026 Sudarshan Kishor Chaudhari (SudarshanTechLabs) — see [LICENSE](LICENSE).

The HDRI and textures in `textures/` are from Poly Haven under CC0 (public domain). three.js is MIT-licensed © three.js authors.

---

## About

I'm Sudarshan Kishor Chaudhari, a Senior Quality Engineer, Test Automation specialist, and AI systems builder based in Bangkok, Thailand.

I have 13+ years of experience in software quality engineering, working across SaaS, fintech, gaming, web, mobile, cloud, and digital signage platforms. My background combines hands-on test automation with QA leadership, test strategy, CI/CD, release quality, production investigation, and cross-platform validation.

Alongside my professional QA career, I run [SudarshanTechLabs](https://sudarshantechlabs.com/), my independent engineering and product lab where I design, build, test, and ship software across Android, web, AI, cybersecurity, developer tooling, and cross-platform applications.

### What I work on

- ⚙️ **Quality Engineering & Test Automation** — Playwright, Selenium, Cypress, Appium, API testing, automation frameworks, end-to-end testing, CI/CD, release gates, GitHub Actions, risk-based testing, and production validation
- 🤖 **AI Systems & Automation** — AI agents, multi-agent orchestration, MCP servers, AI-assisted QA, prompt tooling, developer workflows, automation systems, and Claude Code plugins
- 📱 **Mobile & Cross-Platform Applications** — Android applications built with Kotlin and Jetpack Compose, Google Play releases, automated build and publishing pipelines, and cross-platform development spanning iOS, web, Windows, and macOS
- 🌐 **Web Applications & Platforms** — Full-stack applications using Next.js, TypeScript, Firebase, Cloudflare, REST APIs, and modern web infrastructure
- 🛠️ **Developer Tooling & CLI Engineering** — Rust, Python, TypeScript, CLI utilities, multi-repository tooling, build automation, release tooling, and engineering productivity systems
- 🛡️ **Cybersecurity & Observability** — Threat detection, log analysis, security auditing, vulnerability assessment, monitoring, and security-focused developer tools
- 📺 **Digital Signage & Device Platforms** — Content validation, playback testing, device compatibility, production investigation, monitoring, and QA across diverse hardware and operating-system environments

My work sits at the intersection of quality engineering, automation, AI, and software development. I approach products with a QA mindset from the beginning: understanding failure modes, designing for testability, automating repetitive work, and building release confidence into the engineering process.

Through SudarshanTechLabs, I also build products and tools from idea to production, covering architecture, development, testing, CI/CD, release automation, monitoring, and ongoing maintenance.

🌐 [sudarshantechlabs.com](https://sudarshantechlabs.com/) · 💼 [LinkedIn](https://linkedin.com/in/sudarshan-chaudhari) · 🐙 [GitHub](https://github.com/SUDARSHANCHAUDHARI) · ✉️ [sunny.sudarshan@gmail.com](mailto:sunny.sudarshan@gmail.com)
