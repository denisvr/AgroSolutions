import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Dialog } from 'primeng/dialog';
import { Toast } from 'primeng/toast';

import { OpenAlerts } from '../../core/open-alerts';
import { cropName } from '../../i18n/crops';
import { t } from '../../i18n/i18n';
import { describeError } from '../../shared/api-error';
import { Loader } from '../../shared/loader';
import { RuleEngineApiService } from '../rule-engine/api/rule-engine.service';
import { CropLimits } from '../rule-engine/api/rule-engine.models';
import { FarmWithFieldsResponse, FieldResponse } from './api/farm.models';
import { FarmApiService } from './api/farm.service';
import { PlaceFormComponent, Target } from './place-form.component';

const SEARCH_ABOVE = 5;

@Component({
  selector: 'app-farms-page',
  imports: [RouterLink, Dialog, ConfirmDialog, Toast, PlaceFormComponent],
  providers: [ConfirmationService, MessageService],
  templateUrl: './farms.page.html',
  styleUrl: './farms.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FarmsPage {
  private readonly api = inject(FarmApiService);
  private readonly openAlerts = inject(OpenAlerts);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  protected readonly farms = new Loader<FarmWithFieldsResponse[]>();
  protected readonly limits = new Loader<CropLimits>();

  protected readonly search = signal('');
  protected readonly searchable = computed(() => (this.farms.data()?.length ?? 0) > SEARCH_ABOVE);
  protected readonly shown = computed(() => {
    const farms = this.farms.data() ?? [];
    const query = this.searchable() ? this.search().trim().toLowerCase() : '';
    return query
      ? farms.filter((f) =>
          `${f.name} ${f.locationDescription ?? ''}`.toLowerCase().includes(query),
        )
      : farms;
  });

  /** O que o diálogo está editando; nulo com ele fechado. */
  protected readonly editing = signal<Target | null>(null);
  protected readonly deleting = signal<ReadonlySet<string>>(new Set());
  private readonly deleteFailure = signal<unknown>(null);
  protected readonly deleteError = computed(() => {
    const error = this.deleteFailure();
    return error === null ? null : t().farms.removeFailed(describeError(error));
  });
  protected readonly t = t;
  protected readonly cropName = cropName;

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly form = viewChild(PlaceFormComponent);
  /** Quem abriu o diálogo recebe o foco de volta. */
  private trigger: HTMLElement | null = null;

  constructor() {
    this.load();
    this.limits.load(inject(RuleEngineApiService).getCropLimits());
    this.destroyRef.onDestroy(() => {
      this.farms.cancel();
      this.limits.cancel();
    });
  }

  protected load() {
    this.farms.load(this.api.getAllWithFields());
  }

  protected title(target: Target | null): string {
    if (!target) return '';
    const texts = t().farms;
    if (target.kind === 'farm') return target.farm ? texts.editFarm : texts.newFarm;
    return target.field ? texts.editField : texts.newFieldIn(target.farm.name);
  }

  protected open(target: Target, event: Event) {
    this.trigger = event.currentTarget as HTMLElement;
    this.editing.set(target);
  }

  protected close() {
    if (!this.editing()) return;
    this.editing.set(null);
    this.restoreFocus();
  }

  protected onSaved() {
    const target = this.editing()!;
    const created = target.kind === 'farm' ? !target.farm : !target.field;
    const summary =
      target.kind === 'farm'
        ? created
          ? 'farmCreated'
          : 'farmSaved'
        : created
          ? 'fieldCreated'
          : 'fieldSaved';
    this.notify(() => t().farms[summary]);
    this.close();
    this.changed();
  }

  protected deleteFarm(farm: FarmWithFieldsResponse, event: Event) {
    const fields = farm.fields.map((f) => f.name).join(', ');
    this.ask(
      t().farms.removeFarm,
      t().farms.confirmFarm(farm.name, farm.fields.length, fields),
      farm.id,
      this.api.deleteFarm(farm.id),
      (farms) => farms.filter((f) => f.id !== farm.id),
      () => t().farms.farmDeleted,
      event,
    );
  }

  protected deleteField(field: FieldResponse, event: Event) {
    this.ask(
      t().farms.removeField,
      t().farms.confirmField(field.name),
      field.id,
      this.api.deleteField(field.id),
      (farms) => farms.map((f) => ({ ...f, fields: f.fields.filter((x) => x.id !== field.id) })),
      () => t().farms.fieldDeleted,
      event,
    );
  }

  private ask(
    header: string,
    message: string,
    id: string,
    request: ReturnType<FarmApiService['deleteFarm']>,
    remove: (farms: FarmWithFieldsResponse[]) => FarmWithFieldsResponse[],
    done: () => string,
    event: Event,
  ) {
    if (this.deleting().has(id)) return;
    this.trigger = event.currentTarget as HTMLElement;

    this.confirmation.confirm({
      header,
      message,
      defaultFocus: 'reject',
      acceptLabel: t().farms.remove,
      rejectLabel: t().common.cancel,
      rejectButtonProps: { severity: 'secondary', outlined: true },
      reject: () => this.restoreFocus(),
      accept: () => {
        if (this.deleting().has(id)) return;
        this.deleting.update((ids) => new Set(ids).add(id));
        this.deleteFailure.set(null);
        this.restoreFocus();
        const origin = this.trigger;
        // A resposta pode demorar: com um diálogo aberto ou o foco já em outro lugar, fica onde está.
        const stillHere = () =>
          !this.editing() &&
          [null, document.body, origin].includes(document.activeElement as HTMLElement | null);

        // Sem cancelar ao sair da tela: o pedido já pode estar no servidor.
        request.subscribe({
          next: () => {
            // Tira já da tela, para o caso de a atualização falhar.
            this.farms.data.update((farms) => farms && remove(farms));
            this.notify(done);
            this.changed();
            if (stillHere()) this.restoreFocus(origin);
          },
          error: (error: unknown) => {
            this.deleting.update((ids) => new Set([...ids].filter((x) => x !== id)));
            this.deleteFailure.set(error);
          },
        });
      },
    });
  }

  /** O texto é lido na hora, para o aviso na tela acompanhar o idioma. */
  private notify(text: () => string) {
    this.messages.add({
      severity: 'success',
      get summary() {
        return text();
      },
    });
  }

  private changed() {
    this.openAlerts.refresh();
    if (!this.destroyRef.destroyed) this.load();
  }

  /** No botão que abriu; se ele sumiu com o que foi excluído, no título. */
  private restoreFocus(trigger = this.trigger) {
    if (this.destroyRef.destroyed) return;
    const focus = () => {
      const target = trigger?.isConnected ? trigger : this.heading()?.nativeElement;
      target?.focus();
    };
    focus();
    // A linha excluída só sai no próximo desenho.
    afterNextRender(focus, { injector: this.injector });
  }
}
