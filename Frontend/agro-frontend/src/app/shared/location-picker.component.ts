import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { merge } from 'rxjs';
import { Position } from './field-state';

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const BRAZIL: L.LatLngTuple = [-14.2, -51.9];
const CLOSE_ZOOM = 13;
/** Precisão que o banco guarda. */
const round = (value: number) => Math.round(value * 1e6) / 1e6;

/** Escolhe um local no mapa. Os campos de latitude e longitude fazem o mesmo pelo teclado. */
@Component({
  selector: 'app-location-picker',
  imports: [ReactiveFormsModule],
  template: `
    <div #map class="picker-map" role="region" aria-label="Mapa para escolher o local"></div>
    <p class="muted small">Clique no mapa ou arraste o marcador. Também dá para digitar.</p>

    <div class="picker-coordinates">
      <div class="form-field">
        <label for="latitude">Latitude</label>
        <input
          id="latitude"
          type="number"
          step="any"
          [formControl]="latitude()"
          [attr.aria-invalid]="latitude().invalid"
          [attr.aria-describedby]="latitude().invalid ? 'latitude-error' : null"
        />
        @if (latitude().invalid) {
          <span class="form-error" id="latitude-error">Use um valor entre -90 e 90.</span>
        }
      </div>
      <div class="form-field">
        <label for="longitude">Longitude</label>
        <input
          id="longitude"
          type="number"
          step="any"
          [formControl]="longitude()"
          [attr.aria-invalid]="longitude().invalid"
          [attr.aria-describedby]="longitude().invalid ? 'longitude-error' : null"
        />
        @if (longitude().invalid) {
          <span class="form-error" id="longitude-error">Use um valor entre -180 e 180.</span>
        }
      </div>
    </div>

    <div class="picker-actions">
      @if (farm(); as position) {
        <button type="button" class="button use-farm" (click)="set(position)">
          Usar a localização da fazenda
        </button>
      }
      <button type="button" class="button quiet clear" (click)="set(null)">Limpar</button>
    </div>
  `,
  styles: `
    app-location-picker {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .picker-map {
      height: 240px;
      border: 1px solid var(--line);
      border-radius: 10px;
      isolation: isolate;
    }

    .picker-coordinates {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 8px;
    }

    .picker-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .picker-marker {
      border: 3px solid var(--surface);
      border-radius: 50%;
      background: var(--primary);
      box-shadow: 0 1px 4px rgb(0 0 0 / 50%);
    }
  `,
  // O Leaflet cria os próprios elementos, que o estilo encapsulado não alcança.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationPickerComponent {
  readonly latitude = input.required<FormControl<number | null>>();
  readonly longitude = input.required<FormControl<number | null>>();
  /** Onde centralizar enquanto não há posição, e o que o botão da fazenda copia. */
  readonly farm = input<Position | null>(null);

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('map');
  private map?: L.Map;
  private marker?: L.Marker;

  constructor() {
    loadLeafletCss(inject(DOCUMENT));
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const element = this.host().nativeElement;
      const start = this.position() ?? this.farm();
      const map = L.map(element).setView(
        start ? [start.lat, start.lng] : BRAZIL,
        start ? CLOSE_ZOOM : 4,
      );
      this.map = map;
      L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);
      map.on('click', (event) => this.pick(event.latlng));

      const observer =
        typeof ResizeObserver === 'undefined'
          ? null
          : new ResizeObserver(() => map.invalidateSize());
      observer?.observe(element);

      const changes = merge(this.latitude().valueChanges, this.longitude().valueChanges).subscribe(
        () => this.draw(),
      );
      this.draw();

      destroyRef.onDestroy(() => {
        changes.unsubscribe();
        observer?.disconnect();
        map.remove();
      });
    });
  }

  /** Para quem mostra o mapa depois de criá-lo, como um diálogo ao abrir. */
  resize() {
    this.map?.invalidateSize();
  }

  protected set(position: Position | null) {
    for (const [control, value] of [
      [this.latitude(), position?.lat ?? null],
      [this.longitude(), position?.lng ?? null],
    ] as const) {
      control.setValue(value);
      control.markAsDirty();
    }
  }

  private pick(point: L.LatLng) {
    const { lat, lng } = point.wrap();
    this.set({ lat: round(Math.max(-90, Math.min(90, lat))), lng: round(lng) });
  }

  private position(): Position | null {
    const lat = this.latitude();
    const lng = this.longitude();
    return lat.value !== null && lng.value !== null && !lat.invalid && !lng.invalid
      ? { lat: lat.value, lng: lng.value }
      : null;
  }

  private draw() {
    const map = this.map!;
    const position = this.position();
    if (!position) {
      this.marker?.remove();
      this.marker = undefined;
      return;
    }

    const at: L.LatLngTuple = [position.lat, position.lng];
    if (!this.marker) {
      const icon = L.divIcon({ className: 'picker-marker', iconSize: [22, 22] });
      this.marker = L.marker(at, { icon, draggable: true, keyboard: false }).addTo(map);
      this.marker.on('dragend', () => this.pick(this.marker!.getLatLng()));
    } else {
      this.marker.setLatLng(at);
    }
    // Um valor digitado longe leva o mapa junto.
    if (!map.getBounds().contains(at)) {
      map.setView(at, Math.max(map.getZoom(), CLOSE_ZOOM), { animate: false });
    }
  }
}

/** O CSS do Leaflet só é baixado por quem abre um mapa (ver "assets" no angular.json). */
function loadLeafletCss(document: Document) {
  if (document.getElementById('leaflet-css')) return;

  const link = document.createElement('link');
  link.id = 'leaflet-css';
  link.rel = 'stylesheet';
  link.href = 'vendor/leaflet/leaflet.css';
  document.head.appendChild(link);
}
