import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, forkJoin, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';

import { CardModule } from 'primeng/card';
import { DividerModule } from 'primeng/divider';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { FarmApiService } from '../../farm/api/farm.service';
import { RuleEngineApiService } from '../api/rule-engine.service';
import { RuleEngineRule, RuleMetadata, RuleState } from '../api/rule-engine.models';

type FieldOption = { label: string; value: string };

@Component({
  standalone: true,
  selector: 'app-rule-engine-page',
  templateUrl: './rule-engine.page.html',
  styleUrl: './rule-engine.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    CardModule,
    TableModule,
    TagModule,
    SkeletonModule,
    SelectModule,
    DividerModule,
    TooltipModule,
  ],
})
export class RuleEnginePage implements OnInit, OnDestroy {
  private readonly subs = new Subscription();

  // data
  metadata: RuleMetadata[] = [];
  rules: RuleEngineRule[] = [];
  fieldOptions: FieldOption[] = [];
  selectedFieldId: string | null = null;
  state: RuleState[] = [];

  // ui
  loadingInit = true;
  loadingState = false;
  errorInit: string | null = null;
  errorState: string | null = null;

  constructor(
    private readonly engine: RuleEngineApiService,
    private readonly farms: FarmApiService,
    private readonly cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    this.loadAllOnce();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  // ---------------------------------------
  // INIT: load once (fields + metadata + rules)
  // ---------------------------------------
  private loadAllOnce(): void {
    this.loadingInit = true;
    this.errorInit = null;

    const fields$ = this.getFields().pipe(catchError(() => of([] as FieldOption[])));
    const meta$ = this.engine.getMetadata().pipe(catchError(() => of([] as RuleMetadata[])));
    const rules$ = this.engine.getRules().pipe(catchError(() => of([] as RuleEngineRule[])));

    this.subs.add(
      forkJoin({ fields: fields$, metadata: meta$, rules: rules$ })
        .pipe(
          finalize(() => {
            this.loadingInit = false;
            this.cdr.markForCheck();
          })
        )
        .subscribe({
          next: (res) => {
            this.fieldOptions = res.fields ?? [];
            this.metadata = res.metadata ?? [];
            this.rules = res.rules ?? [];

            // se tiver só 1 field, auto seleciona e já carrega state
            if (!this.selectedFieldId && this.fieldOptions.length === 1) {
              this.selectedFieldId = this.fieldOptions[0].value;
              this.loadState();
            }
          },
          error: (err) => {
            this.errorInit = this.humanizeError(err);
          },
        })
    );
  }

  private getFields(): Observable<FieldOption[]> {
    const anyFarms = this.farms as any;

    if (typeof anyFarms.getFields === 'function') {
      return (anyFarms.getFields() as Observable<any[]>).pipe(
        map((fields) => (fields ?? []).map((f) => ({ label: f.name, value: String(f.id) })))
      );
    }

    return this.farms.getFarms().pipe(map((farms: any[]) => this.extractFieldsFromFarms(farms)));
  }

  private extractFieldsFromFarms(farms: any[]): FieldOption[] {
    const opts: FieldOption[] = [];

    for (const farm of farms ?? []) {
      for (const f of farm.fields ?? []) {
        opts.push({ label: f.name, value: String(f.id) });
      }
    }

    const seen = new Set<string>();
    return opts.filter((o) => (seen.has(o.value) ? false : (seen.add(o.value), true)));
  }

  // ---------------------------------------
  // FIELD CHANGE -> load state automatically
  // ---------------------------------------
  onFieldChange(): void {
    this.state = [];
    this.errorState = null;
    this.cdr.markForCheck();
    this.loadState();
  }

  private loadState(): void {
    if (!this.selectedFieldId) return;

    this.loadingState = true;
    this.errorState = null;
    this.cdr.markForCheck();

    this.subs.add(
      this.engine
        .getState(this.selectedFieldId)
        .pipe(
          map((data) => this.sortStateNewestFirst(data ?? [])),
          finalize(() => {
            this.loadingState = false;
            this.cdr.markForCheck();
          })
        )
        .subscribe({
          next: (data) => (this.state = data),
          error: (err) => (this.errorState = this.humanizeError(err)),
        })
    );
  }

  // ---------------------------------------
  // SORT: "mais novo" (updatedAtUtc desc)
  // ---------------------------------------
  private sortStateNewestFirst(list: RuleState[]): RuleState[] {
    return [...list].sort((a, b) => this.sortDateKey(b) - this.sortDateKey(a));
  }

  private sortDateKey(s: RuleState): number {
    const anyS = s as any;
    const d = anyS.updatedAtUtc ?? anyS.lastTriggeredAtUtc ?? anyS.windowStartUtc ?? null;
    const t = d ? new Date(d).getTime() : 0;
    return Number.isFinite(t) ? t : 0;
  }

  // ---------------------------------------
  // UI helpers
  // ---------------------------------------
  getStateByRuleKey(ruleKey: string): RuleState | undefined {
    return this.state.find((s) => s.ruleKey === ruleKey);
  }

  stateLabel(s?: RuleState): string {
    if (!s) return '—';
    return s.alertActive ? 'ALERTA' : 'OK';
  }

  stateSeverity(s?: RuleState): 'success' | 'info' | 'warn' | 'danger' {
    if (!s) return 'info';
    return s.alertActive ? 'danger' : 'success';
  }

  metaLine(m: RuleMetadata): string {
    const a = (m.description ?? '').trim();
    const b = (m.behavior ?? '').trim();
    if (a && b) return `${a} • ${b}`;
    return a || b;
  }

  minutesLabel(min?: number | null, round = false): string {
    if (min == null) return '—';
    const v = round ? Math.round(min) : min;
    return `${v} min`;
  }

  trackByKind = (_: number, m: RuleMetadata) => m.ruleKind;
  trackByRuleId = (_: number, r: RuleEngineRule) => r.id;
  trackByRuleKey = (_: number, s: RuleState) => s.ruleKey;

  private humanizeError(err: any): string {
    if (!err) return 'Erro desconhecido';
    if (typeof err === 'string') return err;
    if (err?.error?.message) return err.error.message;
    if (err?.message) return err.message;
    return 'Falha ao carregar dados';
  }

  // ---------------------------------------
  // EXPLICAÇÃO: AlertTypes por RuleKind (tooltip)
  // ---------------------------------------
  private readonly kindToAlertTypes: Record<string, string[]> = {
    ThresholdDuration: ['Drought', 'Waterlogging', 'HeatStress', 'ColdStress', 'FrostRisk'],
    InstantCooldown: ['HeavyRain'],
    WindowSumThreshold: ['NoRain'],
    DualMetricDuration: ['DiseaseRisk'],
  };

  private readonly alertTypeDesc: Record<string, string> = {
    Drought: 'Seca (solo)',
    Waterlogging: 'Encharcamento',
    NoRain: 'Sem chuva',
    HeatStress: 'Estresse térmico',
    ColdStress: 'Estresse por frio',
    FrostRisk: 'Risco de geada',
    HeavyRain: 'Chuva intensa',
    DiseaseRisk: 'Risco de doença/praga'
  };

  private getKindAlertTypes(kind: string): string[] {
    return this.kindToAlertTypes[kind] ?? [];
  }

  private alertTypeLabel(type: string): string {
    const desc = this.alertTypeDesc[type];
    return desc ? `${type} · ${desc}` : type;
  }

  kindFullTooltip(m: RuleMetadata): string {
    const line = this.metaLine(m);
    const types = this.getKindAlertTypes(m.ruleKind);

    const typesBlock = types.length
      ? types.map((t) => `• ${this.alertTypeLabel(t)}`).join('\n')
      : '• —';

    return `${m.ruleKind}\n\n${line}\n\nAlertTypes:\n${typesBlock}`;
  }
  // Tooltips dos headers (colunas) — explicação + enums quando faz sentido
  readonly colTip = {
    name: [
      'Nome amigável da regra (o que aparece para o usuário).',
      '',
      'Abaixo fica o "Key" (ruleKey), usado para identificar a regra no engine.',
    ].join('\n'),

    kind: [
      'Tipo de regra (define o comportamento do engine).',
      '',
      'Valores (RuleKind):',
      '• ThresholdDuration — condição deve permanecer verdadeira por um tempo (min).',
      '• ThresholdInstantCooldown — dispara imediato e entra em cooldown (min).',
      '• WindowSumThreshold — soma/agrupa em janela (histórico).',
      '• DualMetricDuration — duas métricas + duração.',
    ].join('\n'),

    metric: [
      'Métrica avaliada pela regra.',
      '',
      'Valores comuns (Metric):',
      '• TemperatureC — temperatura (°C).',
      '• SoilMoisturePercent — umidade do solo (%).',
      '• RainMm — chuva (mm).',
      '',
      'Obs: a lista exata depende do backend; aqui estão as que você já usa.',
    ].join('\n'),

    condition: [
      'Operador + threshold (limiar) usado na avaliação.',
      '',
      'Operadores (comparação):',
      '• LessThan, LessOrEqual',
      '• GreaterThan, GreaterOrEqual',
      '• Equal, NotEqual (se existir no backend)',
      '',
      'Ex: GreaterOrEqual 70',
    ].join('\n'),

    duration: [
      'Tempo mínimo que a condição deve ficar verdadeira para disparar.',
      '',
      'Unidade: minutos.',
      '• Pode ser qualquer número (configurável).',
      '• “—” quando não se aplica ao Kind.',
    ].join('\n'),

    cooldown: [
      'Tempo de “anti-spam” após disparar um alerta.',
      '',
      'Unidade: minutos.',
      '• Pode ser qualquer número (configurável).',
      '• “—” quando não se aplica ao Kind.',
    ].join('\n'),

    state: [
      'Estado atual da regra no talhão selecionado (RuleState).',
      '',
      'Valores:',
      '• OK — monitorando / sem alerta ativo.',
      '• ALERTA — alerta ativo.',
      '• — — sem estado (ainda não processou ou sem leituras).',
    ].join('\n'),
  };
}