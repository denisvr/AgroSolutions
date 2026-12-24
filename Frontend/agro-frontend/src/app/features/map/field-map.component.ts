import {
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  ChangeDetectionStrategy,
  DOCUMENT,
} from '@angular/core';
import * as L from 'leaflet';
import { STATE_INFO } from '../../shared/field-state';
import { MapPoint, nextSelection } from './map-model';

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const BRAZIL: L.LatLngTuple = [-14.2, -51.9];
/** Perto o bastante para separar talhões vizinhos da mesma fazenda. */
const FIELD_ZOOM = 13;

/** Único ponto do app que conhece o Leaflet. */
@Component({
  selector: 'app-field-map',
  template: `<div #host class="field-map" role="region" aria-label="Mapa dos talhões"></div>`,
  styleUrl: './field-map.component.scss',
  // O Leaflet cria os próprios elementos, que o estilo encapsulado não alcança.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FieldMapComponent {
  readonly points = input.required<MapPoint[]>();
  readonly selectedId = input<string | null>(null);
  /** Um objeto novo a cada pedido para centralizar, mesmo no talhão já selecionado. */
  readonly focus = input<{ fieldId: string } | null>(null);
  readonly fieldSelected = output<string>();

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly map = signal<L.Map | null>(null);
  private readonly markers = new Map<string, { point: MapPoint; marker: L.Marker }>();
  private fitted = false;

  constructor() {
    loadLeafletCss(inject(DOCUMENT));
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const element = this.host().nativeElement;
      const map = L.map(element).setView(BRAZIL, 4);
      L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);

      // O menu lateral muda a largura do mapa sem redimensionar a janela.
      const observer =
        typeof ResizeObserver === 'undefined'
          ? null
          : new ResizeObserver(() => map.invalidateSize());
      observer?.observe(element);

      destroyRef.onDestroy(() => {
        observer?.disconnect();
        map.remove();
      });
      this.map.set(map);
    });

    effect(() => {
      const map = this.map();
      const points = this.points();
      if (map) untracked(() => this.draw(map, points));
    });

    effect(() => {
      this.selectedId();
      untracked(() => this.highlight());
    });

    effect(() => {
      const request = this.focus();
      const map = this.map();
      if (!map || !request) return;

      const found = untracked(this.points).find((p) => p.fieldIds.includes(request.fieldId));
      if (!found) return;

      // Sem animação: durante uma, o Leaflet ignora o próximo pedido, e o mapa ficaria no talhão errado.
      map.setView([found.lat, found.lng], Math.max(map.getZoom(), FIELD_ZOOM), { animate: false });
    });
  }

  private draw(map: L.Map, points: MapPoint[]) {
    this.markers.forEach(({ marker }) => marker.remove());
    this.markers.clear();

    for (const point of points) {
      const marker = L.marker([point.lat, point.lng], { icon: iconFor(point) }).addTo(map);
      const select = () =>
        this.fieldSelected.emit(nextSelection(point.fieldIds, this.selectedId()));

      marker.on('click', select);
      // O Leaflet deixa a marca focável, mas não a aciona pelo teclado.
      marker.on('keydown', (event) => {
        const { originalEvent } = event as L.LeafletKeyboardEvent;
        if (originalEvent.key !== 'Enter' && originalEvent.key !== ' ') return;
        originalEvent.preventDefault();
        select();
      });

      marker.getElement()?.setAttribute('aria-label', point.label);
      marker.getElement()?.setAttribute('title', point.label);
      this.markers.set(point.key, { point, marker });
    }

    this.highlight();

    // Só no começo: atualizar os dados não muda o que o usuário está vendo.
    if (!this.fitted && points.length > 0) {
      this.fitted = true;
      const bounds = L.latLngBounds(points.map((p): L.LatLngTuple => [p.lat, p.lng]));
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14, animate: false });
    }
  }

  private highlight() {
    const selectedId = this.selectedId();

    this.markers.forEach(({ point, marker }) => {
      const selected = selectedId !== null && point.fieldIds.includes(selectedId);
      marker.getElement()?.classList.toggle('field-marker--selected', selected);
      marker.getElement()?.setAttribute('aria-pressed', String(selected));
      // Em marcas sobrepostas, a selecionada fica na frente, depois as piores.
      marker.setZIndexOffset(selected ? 2000 : severityOffset(point));
    });
  }
}

function severityOffset({ state }: MapPoint): number {
  return state === 'critical' ? 1000 : state === 'warning' ? 500 : 0;
}

function iconFor(point: MapPoint): L.DivIcon {
  const count =
    point.fieldIds.length > 1
      ? `<span class="field-marker__count">${point.fieldIds.length}</span>`
      : '';

  return L.divIcon({
    className: `field-marker field-marker--${point.state}`,
    html: `<i class="${STATE_INFO[point.state].icon}" aria-hidden="true"></i>${count}`,
    iconSize: [32, 32],
  });
}

/** O CSS do Leaflet só é baixado por quem abre o mapa (ver "assets" no angular.json). */
function loadLeafletCss(document: Document) {
  if (document.getElementById('leaflet-css')) return;

  const link = document.createElement('link');
  link.id = 'leaflet-css';
  link.rel = 'stylesheet';
  link.href = 'vendor/leaflet/leaflet.css';
  document.head.appendChild(link);
}
