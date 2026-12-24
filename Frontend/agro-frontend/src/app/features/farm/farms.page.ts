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
  protected readonly deleteError = signal<string | null>(null);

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
    if (target.kind === 'farm') return target.farm ? 'Editar fazenda' : 'Nova fazenda';
    return target.field ? 'Editar talhão' : `Novo talhão em ${target.farm.name}`;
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
          ? 'Fazenda cadastrada.'
          : 'Fazenda salva.'
        : created
          ? 'Talhão cadastrado.'
          : 'Talhão salvo.';
    this.messages.add({ severity: 'success', summary });
    this.close();
    this.changed();
  }

  protected deleteFarm(farm: FarmWithFieldsResponse, event: Event) {
    const count = farm.fields.length;
    const fields = farm.fields.map((f) => f.name).join(', ');
    const lost = !count
      ? 'Ela não tem talhões.'
      : `${count === 1 ? 'O talhão dela também será excluído' : `Os ${count} talhões dela também serão excluídos`}: ${fields}. As leituras e os alertas deixam de aparecer.`;
    this.ask(
      'Excluir fazenda',
      `Excluir a fazenda "${farm.name}"? ${lost} Não há como desfazer.`,
      farm.id,
      this.api.deleteFarm(farm.id),
      (farms) => farms.filter((f) => f.id !== farm.id),
      'Fazenda excluída.',
      event,
    );
  }

  protected deleteField(field: FieldResponse, event: Event) {
    this.ask(
      'Excluir talhão',
      `Excluir o talhão "${field.name}"? As leituras e os alertas dele deixam de aparecer. Não há como desfazer.`,
      field.id,
      this.api.deleteField(field.id),
      (farms) => farms.map((f) => ({ ...f, fields: f.fields.filter((x) => x.id !== field.id) })),
      'Talhão excluído.',
      event,
    );
  }

  private ask(
    header: string,
    message: string,
    id: string,
    request: ReturnType<FarmApiService['deleteFarm']>,
    remove: (farms: FarmWithFieldsResponse[]) => FarmWithFieldsResponse[],
    done: string,
    event: Event,
  ) {
    if (this.deleting().has(id)) return;
    this.trigger = event.currentTarget as HTMLElement;

    this.confirmation.confirm({
      header,
      message,
      defaultFocus: 'reject',
      acceptLabel: 'Excluir',
      rejectLabel: 'Cancelar',
      rejectButtonProps: { severity: 'secondary', outlined: true },
      reject: () => this.restoreFocus(),
      accept: () => {
        if (this.deleting().has(id)) return;
        this.deleting.update((ids) => new Set(ids).add(id));
        this.deleteError.set(null);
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
            this.messages.add({ severity: 'success', summary: done });
            this.changed();
            if (stillHere()) this.restoreFocus(origin);
          },
          error: (error: unknown) => {
            this.deleting.update((ids) => new Set([...ids].filter((x) => x !== id)));
            this.deleteError.set(`Não foi possível excluir. ${describeError(error)}`);
          },
        });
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
