# Dumpster Battle
Home-screen web app for planning our volleyball tournaments.

- `public/` is the app. No build step.
  `app.js` screens and actions, `sync.js` shared crew data, `art.js` drawings, `app.css` look
- `src/worker.js` keeps each crew's list and photos in a Cloudflare Durable Object
- `public/watch.html` is the read-only player page. `forPlayers` in the worker decides what it gets
- `npm install && npm run dev` runs it locally. Cloudflare deploys it on every push to `main`

Names and photos live only in Cloudflare and on the crew's phones, never in this repository.
