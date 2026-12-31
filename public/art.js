'use strict';
/* Drawings, as code. */
// Each team wears a numbered jersey in its own color. Too small to read a number? Just the jersey.
const KINDS = ['Orange', 'Red', 'Blue', 'Green', 'Purple', 'Yellow', 'Teal', 'Pink'].map((name, i) => ({ name, bg: `var(--t${i + 1})` }));
const emblem = (k, s = 26) => `<svg width="${s}" height="${s}" viewBox="0 0 40 40" fill="currentColor" aria-hidden="true"><path d="M13 3.500 5 6.500Q3 7.300 2.400 9.300L.4 16.500Q.1 17.800 1.300 18.300L7 20.300Q8.200 20.600 8.600 19.500L9 18.500V34.500Q9 37 11.500 37H28.500Q31 37 31 34.500V18.500L31.400 19.500Q31.800 20.600 33 20.300L38.700 18.300Q39.900 17.800 39.600 16.500L37.600 9.300Q37 7.300 35 6.500L27 3.500Q20 11 13 3.500Z"/>${s < 18 ? '' : `<text x="20" y="30.500" text-anchor="middle" fill="var(--e)" style="font:800 19px Archivo,sans-serif">${k + 1}</text>`}</svg>`;
const cover = (yes, total, note) => `<div class="cover"><b class="big">${yes}</b><div><p>of ${total} said yes</p><p class="left">${note}</p></div></div>`;
