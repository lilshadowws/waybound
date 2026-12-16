// Colours of the route line per look and day or night. Each is picked to stand
// out from that look's road colours and ground (tests/routecolors.test.mjs
// checks the contrast), with a dark or light casing so it also reads where a
// road of a similar colour runs underneath. `glow` adds a soft halo (Neon City).
export const ROUTE = {
  normal: { day: { line: '#2563eb', casing: '#0f2a6b', alt: '#8a94a6' }, night: { line: '#8cc2ff', casing: '#06133a', alt: '#7b8498' } },
  satellite: { day: { line: '#00b8ff', casing: '#ffffff', alt: '#d7dde6' }, night: { line: '#00b8ff', casing: '#ffffff', alt: '#d7dde6' } },
  block: { day: { line: '#2fd6ff', casing: '#000000', alt: '#c8c8c8' }, night: { line: '#4fe0ff', casing: '#000000', alt: '#9a9a9a' } },
  la: { day: { line: '#d4006a', casing: '#3b0030', alt: '#8c7f9a' }, night: { line: '#ff2d95', casing: '#12000d', alt: '#8a7a99' } },
  souls: { day: { line: '#7fd7ff', casing: '#0b1a26', alt: '#8a8f99' }, night: { line: '#8fe0ff', casing: '#040a10', alt: '#6c7480' } },
  cyber: { day: { line: '#ffffff', casing: '#05030c', alt: '#9d8cff', glow: '#ffffff' }, night: { line: '#ffffff', casing: '#05030c', alt: '#9d8cff', glow: '#ffffff' } },
  west: { day: { line: '#b3261e', casing: '#3b1d0a', alt: '#8a7557' }, night: { line: '#ff8a70', casing: '#12070a', alt: '#7a6a52' } },
  kart: { day: { line: '#ffd400', casing: '#1b1b1f', alt: '#cfd3ff' }, night: { line: '#ffd400', casing: '#0c0c10', alt: '#aab0e8' } },
  stellar: { day: { line: '#00b8c8', casing: '#06222a', alt: '#8a959c' }, night: { line: '#4ff0e0', casing: '#031016', alt: '#7e8c94' } },
  lego: { day: { line: '#ffd33d', casing: '#161616', alt: '#e7e7e7' }, night: { line: '#ffd33d', casing: '#0a0a0a', alt: '#aaaaaa' } },
};

export function routeColours(look, theme) {
  return (ROUTE[look] || ROUTE.normal)[theme] || ROUTE.normal.day;
}
