# SwissWatches Magazine — 3D ლოგო (PixiJS 3D + TypeScript)

    npm install
    npm run dev      # დეველოპმენტი
    npm run build    # dist/

- `src/logo.svg` — ორიგინალი ლოგო (ასოები უკვე path-ებია)
- `src/svg.ts` — SVG → კონტურები და ხვრელები
- `src/extrude.ts` — კონტურები → 3D გეომეტრია (bevel-ით)
- `src/main.ts` — სცენა, მასალები, სიღრმე (`LAYERS`), ანიმაცია, კამერა
