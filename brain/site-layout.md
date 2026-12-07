# Site layout (since 7 Dec 2026)

- The published site (`site/`) is monitoring only: landing, sample report, brand assets, privacy, terms.
- The marketplace, valuation desk, task finder (`server/`, `api/`) and price tools were deleted on 7 Dec 2026. They
  are in git history (commit 3365228). Don't bring them back unless asked.
- The build injects preview tags at the page's `<link rel="icon">`: every published page needs one, or the build fails.
- Python's `http.server` keeps serving a deleted `dist/` after a rebuild: restart it before taking screenshots, and
  write each screenshot to a new file name (a re-read of the same path can show the old image).
