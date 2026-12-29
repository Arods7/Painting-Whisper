# Building the fast gallery

Run `python -m pip install -r scripts/requirements-build.txt`, `python scripts/fetch_assets.py`, `python scripts/optimize_assets.py`, then `python scripts/build_art_pages.py`. The hosting workflow performs these steps before uploading the site.

The optimizer only reads the existing project artwork files. It generates 640px and 1280px WebP renditions (without upscaling), adds intrinsic dimensions and responsive sources to the build copy of `data.js`, and converts the three original fonts to WOFF2. Original reproductions are retained. The source `data.js` stays unchanged in Git; the hosting repository contains the optimized build. Repeated local builds use `original_image_file` to avoid recompressing generated renditions.

The original 100-artwork daily rotation renders immediately. Optional approved posts load in the background; archive search, nationality, style, sorting and deep links are preserved when those posts arrive. Artwork detail pages request only the selected remote post. Audio loads on playback, not on page entry.

Public gallery data uses `https://api.paintingwhisper.art`. The existing Telegram callback remains on its original hostname, configured with `TELEGRAM_WEBHOOK_ORIGIN`; moving the public API does not replace the bot webhook. Admin cookies and private responses are not cached. Root and www DNS records are proxied by Cloudflare; GitHub Pages remains the origin. Do not cache `/api/admin/*` or `/api/auth/*`.

Measurements made from this development environment are not measurements from an Iranian ISP. CDN routing and local asset reduction can improve reachability and transfer time, but ISP filtering or network outages require a real test from the affected connection.


The home page uses `cinema.js` instead of the archive renderer. It starts with the daily artwork, then a short scenic selection and up to two approved recent posts. Only the current slide and its next image are requested initially; a pending image never replaces an already visible slide. The player module is imported on demand and uses only the existing project recordings. `templates/art-shell.html` supplies the independent shell for static detail pages. Fetch the pinned title fonts with `python scripts/fetch_type_fonts.py` before the asset optimization step.
