import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
} from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { Observable } from 'rxjs';

import { DEMO } from '../../core/demo';
import { t } from '../../i18n/i18n';
import { dateTime } from '../../shared/format';
import { describeError } from '../../shared/api-error';
import { Loader } from '../../shared/loader';
import { SensorKeyStatus } from '../sensor/api/sensor.models';
import { SensorApiService } from '../sensor/api/sensor.service';

/** A chave dos sensores do talhão. A chave criada fica só na memória, até sair daqui. */
@Component({
  selector: 'app-sensor-key',
  templateUrl: './sensor-key.component.html',
  styleUrl: './sensor-key.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SensorKeyComponent {
  private readonly api = inject(SensorApiService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly demo = !!inject(DEMO, { optional: true });

  readonly fieldId = input.required<string>();
  readonly version = input(0);

  // Tudo isto é de um talhão só: recomeça quando ele muda.
  protected readonly created = linkedSignal({
    source: this.fieldId,
    computation: (): string | null => null,
  });
  protected readonly busy = linkedSignal({ source: this.fieldId, computation: () => false });
  /** Uma função, para o aviso acompanhar o idioma. */
  private readonly failed = linkedSignal({
    source: this.fieldId,
    computation: (): (() => string) | null => null,
  });
  protected readonly failure = computed(() => this.failed()?.() ?? null);
  /** Se a última cópia deu certo; nulo sem nenhuma. */
  protected readonly copied = linkedSignal({
    source: this.created,
    computation: (): boolean | null => null,
  });
  protected readonly t = t;
  protected readonly dateTime = dateTime;
  protected readonly status = new Loader<SensorKeyStatus>();

  private shown = '';

  constructor() {
    effect(() => {
      this.version();
      this.fieldId();
      untracked(() => this.load());
    });
    this.destroyRef.onDestroy(() => this.status.cancel());
  }

  protected load() {
    const fieldId = this.fieldId();
    this.status.load(this.api.getSensorKey(fieldId), { keep: fieldId === this.shown });
    this.shown = fieldId;
  }

  protected create() {
    this.send(this.api.createSensorKey(this.fieldId()), 'createFailed', (created) => {
      this.created.set(created.key);
      this.status.data.set({ exists: true, createdAtUtc: created.createdAtUtc });
    });
  }

  protected replace() {
    this.ask(t().sensorKey.replace, () => this.create());
  }

  protected remove() {
    this.ask(t().sensorKey.remove, () =>
      this.send(this.api.deleteSensorKey(this.fieldId()), 'removeFailed', () => {
        this.created.set(null);
        this.status.data.set({ exists: false });
      }),
    );
  }

  protected copy(key: string) {
    const failed = () => this.copied.set(false);
    // Sem HTTPS o navegador não oferece a área de transferência.
    if (!navigator.clipboard) return failed();
    navigator.clipboard.writeText(key).then(() => this.copied.set(true), failed);
  }

  private ask(action: string, accept: () => void) {
    const fieldId = this.fieldId();
    this.confirmation.confirm({
      header: action,
      message: t().sensorKey.confirm,
      acceptLabel: action,
      rejectLabel: t().common.cancel,
      rejectButtonStyleClass: 'p-button-outlined',
      defaultFocus: 'reject',
      accept: () => {
        if (fieldId === this.fieldId()) accept();
      },
    });
  }

  private send<T>(
    request: Observable<T>,
    failure: 'createFailed' | 'removeFailed',
    done: (result: T) => void,
  ) {
    const fieldId = this.fieldId();
    const current = () => !this.destroyRef.destroyed && fieldId === this.fieldId();
    this.busy.set(true);
    this.failed.set(null);
    this.status.cancel();

    // Sem cancelar ao sair: o pedido já pode estar no servidor.
    request.subscribe({
      next: (result) => {
        if (!current()) return;
        this.busy.set(false);
        done(result);
      },
      error: (err: unknown) => {
        if (!current()) return;
        this.busy.set(false);
        this.failed.set(() => t().sensorKey[failure](describeError(err)));
      },
    });
  }
}
