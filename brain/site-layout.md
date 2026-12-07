# Site layout (since 7 Dec 2026)

- The published site (`site/`) is monitoring only: landing, sample report, brand assets, privacy, terms.
- The marketplace and valuation desk live unpublished in `marketplace/`, same paths as under `site/`. Restore steps in
  `marketplace/README.md`. Don't add marketplace links back to the live site unless asked.
- The build injects preview tags at the page's `<link rel="icon">`: every published page needs one, or the build fails.
- Python's `http.server` keeps serving a deleted `dist/` after a rebuild: restart it before taking screenshots, and
  write each screenshot to a new file name (a re-read of the same path can show the old image).
