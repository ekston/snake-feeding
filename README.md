# Snake feeding

Photo cards with portion sizes, due dates and a shared feeding log.

Page: https://ekston.github.io/snake-feeding/

- `index.html`, `store.js`, `photos/`: the page, served by GitHub Pages
  - A feeding is `given` (rat is in, not eaten yet), `fed` or `refused`. `given` moves on to one of the other two and keeps the date the rat went in.
  - `#feeding` opens the feeding screen: a compact list with filters.
- `export.js`: the Excel export, in the owner's sheet layout
- `worker/`: the feeding log, a Cloudflare Worker called `snake-feeding` with a D1 database

Anyone can view the page. Logging a feeding needs the PIN, which is the Worker secret `PIN`. It is not stored in this repository.
