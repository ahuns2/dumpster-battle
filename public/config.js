// Where shared crews live. Empty means the app works on one phone only.
const CREW_API = '/api/crews';
// The player page is the same app, read only, on its own link.
const WATCH = document.documentElement.hasAttribute('data-watch'), API = WATCH ? '/api/watch' : CREW_API;
