import * as L from 'leaflet';
import { t } from '../i18n/i18n';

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

/** Os botões de zoom do Leaflet, no idioma da tela. Chamar num `effect`. */
export function translateZoom(map: HTMLElement): void {
  const { zoomIn, zoomOut } = t().map;
  for (const [selector, text] of [
    ['.leaflet-control-zoom-in', zoomIn],
    ['.leaflet-control-zoom-out', zoomOut],
  ]) {
    const button = map.querySelector(selector);
    button?.setAttribute('title', text);
    button?.setAttribute('aria-label', text);
  }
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
