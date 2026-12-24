import {
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  effect,
  Injector,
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
import { t } from '../../i18n/i18n';
import { STATE_INFO } from '../../shared/field-state';
import { BRAZIL, FIELD_ZOOM, addTiles, loadLeafletCss, translateZoom } from '../../shared/leaflet';
import { MapPoint, nextSelection } from './map-model';

/** Único ponto do app que conhece o Leaflet. */
@Component({
  selector: 'app-field-map',
  template: `<button type="button" class="button field-map__all" (click)="showAll()">
      {{ t().map.showAll }}
    </button>
    <div #host class="field-map" role="region" [attr.aria-label]="t().map.mapLabel"></div>`,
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
  /** Quando muda (o filtro de fazenda), o mapa enquadra de novo as marcas. */
  readonly refit = input('');
  readonly fieldSelected = output<string>();

  protected readonly t = t;
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly map = signal<L.Map | null>(null);
  private readonly markers = new Map<string, { point: MapPoint; marker: L.Marker }>();
  private fitted = false;

  constructor() {
    loadLeafletCss(inject(DOCUMENT));
    const destroyRef = inject(DestroyRef);
    const injector = inject(Injector);

    afterNextRender(() => {
      const element = this.host().nativeElement;
      const map = L.map(element).setView(BRAZIL, 4);
      addTiles(map);
      effect(() => translateZoom(element), { injector });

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
      this.refit();
      const map = this.map();
      if (map) untracked(() => this.fitAll(map));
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

  /** Volta a mostrar todas as marcas, depois de aproximar de um talhão. */
  protected showAll() {
    const map = this.map();
    if (map) this.fitAll(map);
  }

  private fitAll(map: L.Map) {
    const points = this.points();
    if (!points.length) return;

    this.fitted = true;
    const bounds = L.latLngBounds(points.map((p): L.LatLngTuple => [p.lat, p.lng]));
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14, animate: false });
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
    if (!this.fitted) this.fitAll(map);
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
