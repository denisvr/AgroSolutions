import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';

import { cropName, storedCrop } from '../../i18n/crops';
import { t } from '../../i18n/i18n';
import { describeError } from '../../shared/api-error';
import { cropLimitText } from '../../shared/crop-limit';
import { positionOf } from '../../shared/field-state';
import { LocationPickerComponent } from '../../shared/location-picker.component';
import { CropLimits } from '../rule-engine/api/rule-engine.models';
import { FarmWithFieldsResponse, FieldResponse } from './api/farm.models';
import { FarmApiService } from './api/farm.service';

/** O que o diálogo edita: uma fazenda (nova sem `farm`) ou um talhão dela (novo sem `field`). */
export type Target =
  | { kind: 'farm'; farm?: FarmWithFieldsResponse }
  | { kind: 'field'; farm: FarmWithFieldsResponse; field?: FieldResponse };

const notBlank = ({ value }: AbstractControl): ValidationErrors | null =>
  value.trim() ? null : { required: true };

const coordinate = (limit: number) =>
  new FormControl<number | null>(null, [Validators.min(-limit), Validators.max(limit)]);

@Component({
  selector: 'app-place-form',
  imports: [ReactiveFormsModule, LocationPickerComponent],
  templateUrl: './place-form.component.html',
  styles: `
    form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    fieldset {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 0;
      padding: 0;
      border: 0;
      min-width: 0;
    }

    legend {
      font-weight: 600;
      margin-bottom: 4px;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlaceFormComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  readonly target = input.required<Target>();
  /** Nulo se a consulta falhou: o formulário funciona sem a dica. */
  readonly limits = input<CropLimits | null>(null);
  readonly saved = output<void>();
  readonly cancelled = output<void>();

  private readonly picker = viewChild(LocationPickerComponent);
  readonly saving = signal(false);
  private readonly failure = signal<unknown>(null);
  protected readonly error = computed(() =>
    this.failure() === null ? null : describeError(this.failure()),
  );
  protected readonly t = t;
  protected readonly cropName = cropName;
  private readonly submitted = signal(false);

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [notBlank, Validators.maxLength(120)],
    }),
    crop: new FormControl('', { nonNullable: true }),
    place: new FormControl('', { nonNullable: true }),
    latitude: coordinate(90),
    longitude: coordinate(180),
  });

  private readonly crop = toSignal(this.form.controls.crop.valueChanges, { initialValue: '' });
  protected readonly cropHint = computed(() =>
    cropLimitText(this.limits(), this.crop()),
  );
  protected readonly isField = computed(() => this.target().kind === 'field');
  protected readonly placeMax = computed(() => (this.isField() ? 500 : 250));
  protected readonly farmPosition = computed(() => {
    const target = this.target();
    return target.kind === 'field' ? positionOf(target.farm) : null;
  });

  ngOnInit() {
    const target = this.target();
    const { name, crop, place, latitude, longitude } = this.form.controls;
    place.addValidators(Validators.maxLength(this.placeMax()));
    if (target.kind === 'field') crop.addValidators([notBlank, Validators.maxLength(80)]);

    const current = target.kind === 'field' ? target.field : target.farm;
    name.setValue(current?.name ?? '');
    place.setValue(
      (target.kind === 'field'
        ? target.field?.boundaryDescription
        : target.farm?.locationDescription) ?? '',
    );
    latitude.setValue(current?.latitude ?? null);
    longitude.setValue(current?.longitude ?? null);
    crop.setValue(target.kind === 'field' ? cropName(target.field?.crop ?? '') : '');
  }

  /** O mapa nasce antes de o diálogo terminar de abrir. */
  resize() {
    this.picker()?.resize();
  }

  protected errorOf(name: 'name' | 'crop' | 'place'): string | null {
    const control = this.form.controls[name];
    if (!control.errors || !(control.touched || this.submitted())) return null;
    if (control.errors['required']) return t().placeForm.required;
    return t().placeForm.maxLength(control.errors['maxlength'].requiredLength);
  }

  protected incompletePosition(): boolean {
    const { latitude, longitude } = this.form.controls;
    return this.submitted() && (latitude.value === null) !== (longitude.value === null);
  }

  protected submit() {
    if (this.saving()) return;

    this.submitted.set(true);
    this.failure.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.incompletePosition()) {
      const first =
        this.host.querySelector<HTMLElement>('input.ng-invalid, textarea.ng-invalid') ??
        this.host.querySelector<HTMLElement>('#latitude');
      first?.focus();
      return;
    }

    this.saving.set(true);
    this.request()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saved.emit();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.failure.set(error);
        },
      });
  }

  private request(): Observable<unknown> {
    const target = this.target();
    const value = this.form.getRawValue();
    const name = value.name.trim();
    const place = value.place.trim() || null;
    const { latitude, longitude } = value;

    if (target.kind === 'farm') {
      const body = { name, locationDescription: place, latitude, longitude };
      return target.farm ? this.api.updateFarm(target.farm.id, body) : this.api.createFarm(body);
    }

    const body = {
      name,
      crop: storedCrop(value.crop),
      boundaryDescription: place,
      latitude,
      longitude,
    };
    return target.field
      ? this.api.updateField(target.field.id, body)
      : this.api.createField(target.farm.id, body);
  }
}
