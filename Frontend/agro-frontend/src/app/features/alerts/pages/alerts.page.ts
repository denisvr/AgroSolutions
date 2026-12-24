import { CommonModule } from '@angular/common';
import { Component, computed, effect, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { ToolbarModule } from 'primeng/toolbar';
import { CardModule } from 'primeng/card';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { DialogModule } from 'primeng/dialog';
import { ToastModule } from 'primeng/toast';
import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { MessageService } from 'primeng/api';

import { AlertsApiService } from '../api/alerts.service';
import { AlertResponse } from '../api/alerts.models';
import { FarmApiService } from '../../farm/api/farm.service';

type UiSeverity = 'All' | 'Info' | 'Warning' | 'Critical';
type UiStatus = 'All' | 'Active' | 'Resolved';

interface FieldPick {
    farmId: string;
    farmName: string;
    fieldId: string;
    fieldName: string;
    label: string;
}

@Component({
    standalone: true,
    selector: 'app-alerts-page',
    imports: [
        CommonModule,
        FormsModule,
        ToolbarModule,
        CardModule,
        TableModule,
        TagModule,
        SelectModule,
        DatePickerModule,
        ButtonModule,
        InputTextModule,
        DialogModule,
        ToastModule,
    ],
    providers: [MessageService],
    templateUrl: './alerts.page.html',
    styleUrl: './alerts.page.scss',
})
export class AlertsPage {

    fieldOptions = signal<FieldPick[]>([]);
    selectedField = signal<FieldPick | null>(null);

    severity = signal<UiSeverity>('All');
    status = signal<UiStatus>('All');
    search = signal<string>('');
    fromDate = signal<Date | null>(null);
    toDate = signal<Date | null>(null);

    loading = signal(false);
    alerts = signal<AlertResponse[]>([]);

    detailsOpen = signal(false);
    selectedAlert = signal<AlertResponse | null>(null);

    filtered = computed(() => {
        const list = this.alerts();
        const sev = this.severity();
        const st = this.status();
        const q = this.search().trim().toLowerCase();
        const from = this.fromDate();
        const to = this.toDate();

        return list.filter(a => {

            const isResolved = !!a.resolvedAtUtc;

            if (st === 'Active' && isResolved) return false;
            if (st === 'Resolved' && !isResolved) return false;


            if (sev !== 'All' && a.severity !== sev) return false;

            if (q) {
                const hay = `${a.type} ${a.severity} ${a.message}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }

            const d = new Date(a.triggeredAtUtc);
            if (from && d < this.startOfDay(from)) return false;
            if (to && d > this.endOfDay(to)) return false;

            return true;
        });
    });

    kpiTotal = computed(() => this.filtered().length);
    kpiActive = computed(() => this.filtered().filter(a => !a.resolvedAtUtc).length);
    kpiCriticalActive = computed(
        () => this.filtered().filter(a => !a.resolvedAtUtc && a.severity === 'Critical').length
    );

    kpiLastTriggered = computed(() => {
        const top = [...this.filtered()].sort((a, b) =>
            new Date(b.triggeredAtUtc).getTime() - new Date(a.triggeredAtUtc).getTime()
        )[0];
        return top ? this.formatUtc(top.triggeredAtUtc) : '—';
    });

    severityOptions = [
        { label: 'Todas', value: 'All' as UiSeverity },
        { label: 'Info', value: 'Info' as UiSeverity },
        { label: 'Warning', value: 'Warning' as UiSeverity },
        { label: 'Critical', value: 'Critical' as UiSeverity },
    ];

    statusOptions = [
        { label: 'Todos', value: 'All' as UiStatus },
        { label: 'Ativos', value: 'Active' as UiStatus },
        { label: 'Resolvidos', value: 'Resolved' as UiStatus },
    ];

    constructor(
        private alertsApi: AlertsApiService,
        private farmsApi: FarmApiService,
        private toast: MessageService,
        private route: ActivatedRoute
    ) {
        this.loadFields();

        effect(() => {
            const f = this.selectedField();
            if (!f) return;
            this.loadAlerts(f.fieldId);
        });
    }

    async loadFields() {
        this.farmsApi.getAllWithFields().subscribe({
            next: (farms: any[]) => {
                const picks: FieldPick[] = farms.flatMap(f =>
                    (f.fields ?? []).map((fld: any) => ({
                        farmId: f.id,
                        farmName: f.name,
                        fieldId: fld.id,
                        fieldName: fld.name,
                        label: `${f.name} / ${fld.name}`,
                    }))
                );
                this.fieldOptions.set(picks);
                // A tela do talhão diz de qual veio: "resolver todos" não pode cair em outro.
                const wanted = this.route.snapshot.queryParamMap.get('fieldId')?.toLowerCase();
                this.selectedField.set(picks.find((p) => p.fieldId === wanted) ?? picks[0] ?? null);
            },
            error: () => {
                this.toast.add({ severity: 'error', summary: 'Erro', detail: 'Falha ao carregar talhões.' });
            },
        });
    }

    loadAlerts(fieldId: string) {
        this.loading.set(true);
        this.alertsApi.getByField(fieldId).subscribe({
            next: (list) => {
                const sorted = [...list].sort(
                    (a, b) => new Date(b.triggeredAtUtc).getTime() - new Date(a.triggeredAtUtc).getTime()
                );
                this.alerts.set(sorted);
                this.loading.set(false);
            },
            error: () => {
                this.loading.set(false);
                this.toast.add({ severity: 'error', summary: 'Erro', detail: 'Falha ao carregar alertas.' });
            },
        });
    }

    clearFilters() {
        this.severity.set('All');
        this.status.set('All');
        this.search.set('');
        this.fromDate.set(null);
        this.toDate.set(null);
    }

    openDetails(a: AlertResponse) {
        this.selectedAlert.set(a);
        this.detailsOpen.set(true);
    }

    resolve(a: AlertResponse) {
        this.alertsApi.resolveById(a.id).subscribe({
            next: () => {
                this.toast.add({ severity: 'success', summary: 'Resolvido', detail: 'Alerta marcado como resolvido.' });

                const f = this.selectedField();
                if (f) this.loadAlerts(f.fieldId);

                if (this.selectedAlert()?.id === a.id) {
                    this.detailsOpen.set(false);
                    this.selectedAlert.set(null);
                }
            },
            error: () => {
                this.toast.add({ severity: 'error', summary: 'Erro', detail: 'Falha ao resolver alerta.' });
            },
        });
    }

    resolveAll() {
        const f = this.selectedField();
        if (!f) return;

        this.alertsApi.resolveAll(f.fieldId).subscribe({
            next: (r) => {
                this.toast.add({
                    severity: 'success',
                    summary: 'Concluído',
                    detail: `Resolvidos: ${r.resolvedCount}`,
                });
                this.loadAlerts(f.fieldId);
            },
            error: () => {
                this.toast.add({ severity: 'error', summary: 'Erro', detail: 'Falha ao resolver todos.' });
            },
        });
    }

    tagSeverity(a: AlertResponse): 'success' | 'info' | 'warn' | 'danger' {
        switch (a.severity) {
            case 'Critical': return 'danger';
            case 'Warning': return 'warn';
            case 'Info': return 'info';
            default: return 'info';
        }
    }

    formatUtc(iso: string | null | undefined): string {
        if (!iso) return '—';
        const d = new Date(iso);
        return d.toLocaleString();
    }

    private startOfDay(d: Date) {
        const x = new Date(d);
        x.setHours(0, 0, 0, 0);
        return x;
    }

    private endOfDay(d: Date) {
        const x = new Date(d);
        x.setHours(23, 59, 59, 999);
        return x;
    }
}
