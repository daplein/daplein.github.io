// Shared map projection, used by the browser (app.js) and by tools/build-map.mjs.
// Simple equirectangular projection scaled by cos(latitude): fine at this size.
export const BOUNDS = { west: -10.9, east: -2.9, south: 51.25, north: 55.55 };
const K = 120; // SVG units per degree of latitude
const COS = Math.cos(((BOUNDS.south + BOUNDS.north) / 2) * Math.PI / 180);
export const WIDTH = Math.round((BOUNDS.east - BOUNDS.west) * COS * K);
export const HEIGHT = Math.round((BOUNDS.north - BOUNDS.south) * K);
export function project(lon, lat) {
  return [(lon - BOUNDS.west) * COS * K, (BOUNDS.north - lat) * K];
}
