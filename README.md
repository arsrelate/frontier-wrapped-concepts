# Frontier Wrapped 2026 — concepts

Live: https://ft-wrapped-concepts.vercel.app

- `/` — board of six hero concepts (01–06)
- `/left-block/` — graphic variants for the left block of the chosen layout (V1–V8)

Static HTML/CSS/JS, opens straight from disk (no build). Fonts are embedded in `shared/fonts.css` / `shared/base.css`; Three.js is bundled in `assets/three.bundle.js` (MIT).
Prices, volumes, PnL and trades in the graphics are demo data.

Deploy: `vercel deploy --prod`
