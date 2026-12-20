// Shared with the project's original product film.
const paths = {
  view:'M2 12Q12 -2 22 12Q12 26 2 12z M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  hide:'M3 3l18 18M9 5.3Q16 2 22 12l-3 3M5 8 2 12Q8 21 15 18M9 10.5Q8 16 14 15',
  bookmark:'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z',
  nodes:'M5 4h4v4H5z M15 2h5v5h-5z M15 17h5v5h-5z M7 8v9a2 2 0 0 0 2 2h6 M9 6h2q2 0 2-1h2',
  save:'M12 3v12M7 10l5 5 5-5M4 15v5h16v-5',
  sync:'M20 10a8 8 0 0 0-14-4L3 9M3 4v5h5M4 14a8 8 0 0 0 14 4l3-3M21 20v-5h-5',
  grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  book:'M12 5C7 2 3 4 3 4v15s4-2 9 1c5-3 9-1 9-1V4s-4-2-9 1v15',
  note:'M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5',
  chart:'M4 3v18h17 M8 15v-5 M13 15V6 M18 15v-8',
  settings:'M3 6h18 M3 12h18 M3 18h18 M8 3v6 M16 9v6 M9 15v6',
  play:'M8 4l12 8-12 8z',
  check:'M4 12l5 5L20 6',
  arrow:'M4 12h15 M14 6l6 6-6 6',
  back:'M20 12H5 M10 6l-6 6 6 6',
  search:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14 M16 16l5 5',
  file:'M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 17h6',
  clock:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 7v6l4 2',
  link:'M10 14l4-4 M9 16l-2 2a4 4 0 0 1-5-5l4-4a4 4 0 0 1 5 0 M15 8l2-2a4 4 0 0 1 5 5l-4 4a4 4 0 0 1-5 0',
pause: 'M8 5v14M16 5v14',
  previous: 'M6 5v14M18 5 8 12l10 7z',
  next: 'M18 5v14M6 5l10 7-10 7z',
  expand: 'M4 9V4h5M15 4h5v5M4 15v5h5M15 20h5v-5',
  text: 'M3 5h18v14H3z M6 11h3 M12 11h5 M6 15h6 M15 15h3',
  menu: 'M3 5h18M3 12h18M3 19h18',
  close: 'M5 5l14 14M5 19 19 5',
  leave: 'M11 4H4v16h7M9 12h12M16 7l5 5-5 5',
  plus: 'M12 4v16M4 12h16',
  sparkle: 'M12 2Q12 11 3 12Q12 13 12 22Q13 13 21 12Q13 11 12 2Z M4 2v5M1.5 4.5h5',
  reset: 'M3 4v6h6M3 10a9 9 0 1 1 1 7',
  external: 'M5 19 19 5 M7 5h12v12',
  down: 'M6 9l6 6 6-6'
};

export function glyph(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  for (const [attr, value] of Object.entries({
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true
  })) svg.setAttribute(attr, value);
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
