import * as L from 'leaflet';

// O que os dois mapas do app têm em comum.

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

export const BRAZIL: L.LatLngTuple = [-14.2, -51.9];
/** Perto o bastante para separar talhões vizinhos da mesma fazenda. */
export const FIELD_ZOOM = 13;

export function addTiles(map: L.Map): void {
  L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);
}

/** O CSS do Leaflet só é baixado por quem abre um mapa (ver "assets" no angular.json). */
export function loadLeafletCss(document: Document): void {
  if (document.getElementById('leaflet-css')) return;

  const link = document.createElement('link');
  link.id = 'leaflet-css';
  link.rel = 'stylesheet';
  link.href = 'vendor/leaflet/leaflet.css';
  document.head.appendChild(link);
}
