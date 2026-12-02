/** SVG фигур (cburnett / Lichess). */
const CBN = {
  q: (F, S, D) =>
    '<g fill="' + F + '" stroke="' + S + '" stroke-width="1.5" stroke-linejoin="round">' +
    '<circle cx="6" cy="12" r="2"/><circle cx="14" cy="9" r="2"/><circle cx="22.5" cy="8" r="2"/>' +
    '<circle cx="31" cy="9" r="2"/><circle cx="39" cy="12" r="2"/>' +
    '<path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" stroke-linecap="butt"/>' +
    '<path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" stroke-linecap="butt"/>' +
    '<path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" stroke="' + D + '" fill="none"/>' +
    '</g>',
  r: (F, S, D) =>
    '<g fill="' + F + '" stroke="' + S + '" stroke-width="1.5" stroke-linejoin="round">' +
    '<path d="M9 39h27v-3H9v3zm3-3v-4h21v4H12zm-1-22V9h4v2h5V9h5v2h5V9h4v5" stroke-linecap="butt"/>' +
    '<path d="M34 14l-3 3H14l-3-3"/>' +
    '<path d="M31 17v12.5H14V17" stroke-linecap="butt" stroke-linejoin="miter"/>' +
    '<path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>' +
    '<path d="M11 14h23" fill="none" stroke-linejoin="miter"/>' +
    '</g>',
  b: (F, S, D) =>
    '<g fill="' + F + '" stroke="' + S + '" stroke-width="1" stroke-linecap="round">' +
    '<path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/>' +
    '<path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>' +
    '<path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z"/>' +
    '<path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke="' + D + '" stroke-linejoin="miter"/>' +
    '</g>',
  n: (F, S, D) =>
    '<g fill="' + F + '" stroke="' + S + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/>' +
    '<path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/>' +
    '<path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.753a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="' + D + '" stroke="' + D + '" stroke-width="1.5"/>' +
    '<path d="M24.55 10.4c-.45 1 .45 2 .45 2M27.1 9c-.45 1 .45 2 .45 2M30.4 9.13c-.45 1 .45 2 .45 2" fill="none" stroke="' + D + '" stroke-width="1"/>' +
    '</g>',
  p: (F, S, D) =>
    '<g fill="' + F + '" stroke="' + S + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"/>' +
    '</g>'
};


export function pieceSVG(color, type) {
  const F = color === "w" ? "#f8f7f2" : "#26221e";
  const S = color === "w" ? "#2f2c26" : "#14120f";
  const D = color === "w" ? "#2f2c26" : "#ececec";
  return `<svg viewBox="0 0 45 45" class="piece" aria-hidden="true">${CBN[type](F, S, D)}</svg>`;
}
