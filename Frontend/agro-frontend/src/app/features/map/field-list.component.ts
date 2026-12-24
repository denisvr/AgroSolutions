import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { cropName } from '../../i18n/crops';
import { t } from '../../i18n/i18n';
import { STATE_INFO, timeAgo } from '../../shared/field-state';
import { MoistureBarComponent } from '../../shared/moisture-bar.component';
import { FieldRow } from './map-model';

@Component({
  selector: 'app-field-list',
  imports: [RouterLink, MoistureBarComponent],
  templateUrl: './field-list.component.html',
  styleUrl: './field-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FieldListComponent {
  readonly rows = input.required<FieldRow[]>();
  readonly now = input.required<Date>();
  readonly selectedId = input<string | null>(null);
  /** Com mais de uma fazenda, o nome dela aparece em destaque. */
  readonly manyFarms = input(false);
  /** Um objeto novo a cada pedido para rolar a lista até o talhão. */
  readonly reveal = input<{ fieldId: string } | null>(null);
  readonly fieldSelected = output<string>();

  protected readonly states = STATE_INFO;
  protected readonly timeAgo = timeAgo;
  protected readonly t = t;
  protected readonly cropName = cropName;

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

    effect(() => {
      const request = this.reveal();
      if (!request) return;

      element
        .querySelector(`[data-field-id="${request.fieldId}"]`)
        ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    });
  }
}
