# SEO change log

## 2026-11-27 — menu category pages

New URLs, not a title rewrite of pages Google has already crawled. whistlestopgrill.com has no Search Console property yet, and public DNS is still Wix.

- Each menu category page now has its own title, description, robots directive, Open Graph tags, breadcrumb, menu, restaurant, and FAQ schema, a visible FAQ, and internal links to the rest of the site.
- Each category also has `site/citations/{id}.ai.txt` and `site/citations/{id}.llms.txt`. The sitewide `ai.txt` and `llms.txt` list every category with its current items and prices.
- `robots.txt` now matches `ai.txt`: admin, homepage options, tests, and downloads stay out of the index.
- Public pages that had no robots meta now say `index, follow`. Existing titles and descriptions were left as they are.

## 2026-12-04 — Toast display overlay, 429 cron fix, and menu parity rebuild

- Added display-only `site/data/menu-overrides.json` applied by `worker/toast.js` on every Toast Menus v2 sync (never overrides prices or 86'd stock): hides POS-only button `shake me a coffee girllll`, cleans internal POS labels/typos (`HH `, `Chix`, `Btl`, `Hennessyyy`, `Dewares`, `Screwball`, `FISH`/`SHRIMP` caps), adds all verified printed menu descriptions (Side 1 & Side 2 PDFs) replacing 5 inaccurate legacy descriptions, adds side notes to Burgers/Sandwiches/Wraps, and adds `Market Price — subject to catch` (`priceNote`) under live Toast `$26` prices on Fresh Gulf Grouper Sandwich & Dinner.
- Fixed live Cloudflare Toast sync cron halt (verified via `wrangler tail` at `21:00:55Z` as `Toast auth failed (429)` from logging in every 30 min on `:00`/`:30`): added KV JWT caching (`toast:auth_token`, ~1-3 logins/day instead of 48/day), cold-cache single-login guard, lightweight `/menus/v2/metadata` + `/stock/v1/inventory` unchanged-tick skip, 429/5xx backoff + 401 refresh retry, `toast:last_error` KV telemetry surfaced via `/api/admin/toast-status`, and off-peak cron schedule `17,47 * * * *` in `wrangler.jsonc`.
- Rebuilt `site/data/menus.json` (345 items from `2026-12-04T19:08:50.691+0000` live Toast POS), `site/menu.html` JSON-LD (removed legacy Scallops/Hummus/Southwest sauce), all 35 `/menu-*.html` pages, 70 citation files, `site/ai.txt`, `site/llms.txt`, and `site/sitemap.xml`. Third-party delivery ordering on `/order.html` and `pickup-order.js` remains paused.

- **Greg West Live Music Hero Upgrade:** Replaced `WSRocker-hero.webp` (1376x768) and `WSRocker.webp` (+ responsive `280/400/480/560/768` & `.jpg`) with crisp regenerated editorial concert photos of local favorite Greg West playing live on Whistle Stop's Edison-lit patio stage (from his real Facebook archive shots `gw_216_2026-04-18.jpg`, `gw_069_2026-09-19.jpg`, `gw_450_2025-07-19.jpg`; zero flyer text or copyrighted graphics). Bumped `?v=3` across `index.html`, `events.html`, `about.html`, `happy-hour.html`, `site/data/site.json`, and `site/data/promos.json`; replaced duplicate blurry `WSRocker2.webp` in `events.html` panel 3 with `WSGoodTimes.webp`; tuned mobile/desktop `object-position`.

- **Unobstructed Hero + Below-Hero Spotlight Strip (`site/index.html`):** Removed the floating middle-right CTA/3D-card tower and bottom-center gift card pill from inside `.hero-scenes` so the right 53%–58% of all 3 hero photographs (fire-pit lounge patio, Greg West live music, and bartenders pouring cocktails) stays completely unobstructed across 1440px, 1280px, and 1024px viewports; moved all 3 conversion widgets (interactive Plates/Drinks 3D showcase synced with the hero slides, Live Music & Weekly Nights card, and Gift Cards card) into a dedicated 3-column `#hero-spotlight` strip immediately below the stats bar. Also updated `Florida Club Wrap` card price to live Toast `$17` and added `priceNote` display to `#home-menu-grid`.
