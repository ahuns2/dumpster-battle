'use strict';
/* All drawings in the app. Original art, drawn as code. Both heads face right in a 120 by 150 box. */
const crow = (body, cut, eye) => `<path d="M-30 160C-26 112 -14 66 8 42 26 22 66 14 82 38 100 40 116 50 126 68 108 64 96 68 82 74 80 96 92 122 98 160Z" fill="${body}"/><path d="M83 60C96 57 108 59 119 64" stroke="${cut}" stroke-width="2" fill="none"/><path d="M50 47 74 53C69 60 58 59 50 47Z" fill="${eye}"/>`;
const cat = (body, cut, eye) => `<path d="M-30 160C-28 120-18 90 4 68L-2 14C12 20 26 30 36 42 44 39 54 39 62 42L74 14C84 26 88 42 88 54 96 62 102 70 108 76 112 82 109 88 102 90 102 99 92 105 80 105 76 118 84 138 92 160Z" fill="${body}"/><path d="M102 90C96 91 90 90 85 86" stroke="${cut}" stroke-width="2" fill="none"/><path d="M60 62C69 58 79 59 85 66 77 70 67 69 60 62Z" fill="${eye}"/>`;
const EMBLEM = [
  // crow
  '<path d="M20 4C11 5 6 12 6 21L2 25 7 27 6 34 12 32 15 37 20 34 25 37 28 32 34 34 33 27 38 25 34 21C34 12 29 5 20 4Z"/><path d="M16 21 20 33 24 21 20 18Z" fill="var(--e)"/><path d="M9 15 17 19 11 21ZM31 15 23 19 29 21Z" fill="var(--e)"/>',
  // cat
  '<path d="M5 4 15 11Q20 9 25 11L35 4 36 21C36 31 28 36 20 36 12 36 4 31 4 21Z"/><path d="M9 19 17 22Q12 27 9 19ZM31 19 23 22Q28 27 31 19Z" fill="var(--e)"/><path d="M18 27H22L20 30Z" fill="var(--e)"/>',
  // owl
  '<path d="M3 5 14 8Q20 6 26 8L37 5 34 14C36 27 30 37 20 37 10 37 4 27 6 14Z"/><circle cx="13" cy="19" r="6" fill="var(--e)"/><circle cx="27" cy="19" r="6" fill="var(--e)"/><circle cx="14" cy="19" r="2.600"/><circle cx="26" cy="19" r="2.600"/><path d="M17.500 24H22.500L20 30Z" fill="var(--e)"/>',
  // eagle
  '<path d="M3 36C3 17 8 5 21 5 29 5 34 9 36 15 39 18 39 25 35 30 34 25 31 22 26 22 25 28 28 32 30 36L23 33 20 37 15 33 11 37 8 33Z"/><path d="M16 12 28 15C25 20 19 19 16 12Z" fill="var(--e)"/>',
];
const KINDS = [
  { name: 'Crows', bg: 'var(--k0)' }, { name: 'Cats', bg: 'var(--k1)' }, { name: 'Owls', bg: 'var(--k2)' }, { name: 'Eagles', bg: 'var(--k3)' }];
const emblem = (k, s = 26) => `<svg width="${s}" height="${s}" viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">${EMBLEM[k]}</svg>`;
const cover = (yes, total, note) => `<div class="cover"><svg viewBox="0 0 250 150" aria-hidden="true"><g transform="translate(14 10)">${crow('var(--a1)', 'var(--bg)', 'var(--k0)')}</g><g transform="translate(262 10) scale(-1 1)">${cat('var(--a2)', 'var(--bg)', 'var(--k1)')}</g></svg>
  <div class="big">${yes}</div><p>of ${total} said yes</p><p class="left">${note}</p></div>`;
