import { AfterViewInit, Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { finalize } from 'rxjs/operators';

import { FarmApiService } from '../../api/farm.service';
import {
    FarmWithFieldsResponse,
    FieldResponse,
    CreateFarmRequest,
    CreateFieldRequest,
} from '../../api/farm.models';

// PrimeNG
import { TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { ToolbarModule } from 'primeng/toolbar';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';

import { MessageService, ConfirmationService } from 'primeng/api';
import { FormsModule } from '@angular/forms';

type Mode = 'create' | 'edit';

@Component({
    standalone: true,
    selector: 'farm-master-detail-page',
    imports: [
        CommonModule,
        FormsModule,
        TableModule,
        ButtonModule,
        ToolbarModule,
        DialogModule,
        InputTextModule,
        TextareaModule,
        SelectModule,
        TagModule,
        ToastModule,
        ConfirmDialogModule,
    ],
    providers: [MessageService, ConfirmationService],
    templateUrl: './farm-master-detail.page.html',
    styleUrls: ['./farm-master-detail.page.scss'], // se o seu estava "styleUrl" e funcionar, pode manter
})
export class FarmMasterDetailPage implements AfterViewInit {
    farms = signal<FarmWithFieldsResponse[]>([]);
    loading = signal(false);
    error = signal<string | null>(null);

    selectedFarmId = signal<string | null>(null);
    selectedFarm = computed(() => {
        const id = this.selectedFarmId();
        return this.farms().find((f) => f.id === id) ?? null;
    });

    fields = computed(() => this.selectedFarm()?.fields ?? []);

    farmFilter = signal('');

    filteredFarms = computed(() => {
        const q = this.farmFilter().trim().toLowerCase();
        if (!q) return this.farms();
        return this.farms().filter(
            (f) =>
                f.name.toLowerCase().includes(q) ||
                (f.locationDescription ?? '').toLowerCase().includes(q)
        );
    });

    farmDialogVisible = signal(false);
    farmDialogMode = signal<Mode>('create');
    farmEditingId = signal<string | null>(null);

    farmForm = signal<CreateFarmRequest>({
        name: '',
        locationDescription: '',
        latitude: null,
        longitude: null,
    });

    fieldDialogVisible = signal(false);
    fieldDialogMode = signal<Mode>('create');
    fieldEditingId = signal<string | null>(null);

    fieldForm = signal<CreateFieldRequest>({
        name: '',
        crop: '',
        boundaryDescription: '',
        latitude: null,
        longitude: null,
    });

    constructor(
        private api: FarmApiService,
        private toast: MessageService,
        private confirm: ConfirmationService,
        private router: Router
    ) { }

    ngAfterViewInit() {
        this.reload();
    }

    reload() {
        const keepId = this.selectedFarmId();
        this.loading.set(true);
        this.error.set(null);

        this.api
            .getAllWithFields()
            .pipe(finalize(() => this.loading.set(false)))
            .subscribe({
                next: (data) => {
                    const list = data ?? [];
                    this.farms.set(list);

                    if (keepId && list.some((f) => f.id === keepId)) {
                        this.selectedFarmId.set(keepId);
                    } else {
                        this.selectedFarmId.set(list[0]?.id ?? null);
                    }
                },
                error: (err) => {
                    this.error.set(this.formatError(err));
                },
            });
    }

    selectFarm(farm: FarmWithFieldsResponse) {
        this.selectedFarmId.set(farm.id);
    }

    openCreateFarm() {
        this.farmDialogMode.set('create');
        this.farmEditingId.set(null);
        this.farmForm.set({ name: '', locationDescription: '', latitude: null, longitude: null });
        this.farmDialogVisible.set(true);
    }

    openEditFarm(farm: FarmWithFieldsResponse) {
        this.farmDialogMode.set('edit');
        this.farmEditingId.set(farm.id);
        this.farmForm.set({
            name: farm.name,
            locationDescription: farm.locationDescription ?? '',
            latitude: farm.latitude ?? null,
            longitude: farm.longitude ?? null,
        });
        this.farmDialogVisible.set(true);
    }

    saveFarm() {
        const req = this.farmForm();
        if (!req.name?.trim()) {
            this.toast.add({
                severity: 'warn',
                summary: 'Nome obrigatório',
                detail: 'Informe o nome da farm.',
            });
            return;
        }

        const mode = this.farmDialogMode();
        const id = this.farmEditingId();

        this.loading.set(true);

        const obs =
            mode === 'create'
                ? this.api.createFarm({
                    name: req.name.trim(),
                    locationDescription: req.locationDescription?.trim() || null,
                    latitude: req.latitude ?? null,
                    longitude: req.longitude ?? null,
                })
                : this.api.updateFarm(id!, {
                    name: req.name.trim(),
                    locationDescription: req.locationDescription?.trim() || null,
                    latitude: req.latitude ?? null,
                    longitude: req.longitude ?? null,
                });

        obs.pipe(finalize(() => this.loading.set(false))).subscribe({
            next: () => {
                this.farmDialogVisible.set(false);
                this.toast.add({
                    severity: 'success',
                    summary: 'Sucesso',
                    detail: mode === 'create' ? 'Farm criada.' : 'Farm atualizada.',
                });
                this.reload();
            },
            error: (err) =>
                this.toast.add({
                    severity: 'error',
                    summary: 'Erro',
                    detail: this.formatError(err),
                }),
        });
    }

    confirmDeleteFarm(farm: FarmWithFieldsResponse) {
        this.confirm.confirm({
            header: 'Excluir farm',
            message: `Excluir "${farm.name}"? Isso removerá os talhões associados.`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Excluir',
            rejectLabel: 'Cancelar',
            accept: () => this.deleteFarm(farm.id),
        });
    }

    private deleteFarm(farmId: string) {
        this.loading.set(true);
        this.api
            .deleteFarm(farmId)
            .pipe(finalize(() => this.loading.set(false)))
            .subscribe({
                next: () => {
                    this.toast.add({
                        severity: 'success',
                        summary: 'Excluída',
                        detail: 'Farm removida.',
                    });
                    if (this.selectedFarmId() === farmId) this.selectedFarmId.set(null);
                    this.reload();
                },
                error: (err) =>
                    this.toast.add({
                        severity: 'error',
                        summary: 'Erro',
                        detail: this.formatError(err),
                    }),
            });
    }

    openCreateField() {
        const farm = this.selectedFarm();
        if (!farm) return;

        this.fieldDialogMode.set('create');
        this.fieldEditingId.set(null);
        this.fieldForm.set({ name: '', crop: '', boundaryDescription: '', latitude: null, longitude: null });
        this.fieldDialogVisible.set(true);
    }
    openEditField(field: FieldResponse) {
        this.fieldDialogMode.set('edit');
        this.fieldEditingId.set(field.id);
        this.fieldForm.set({
            name: field.name,
            crop: field.crop,
            boundaryDescription: field.boundaryDescription ?? '',
            latitude: field.latitude ?? null,
            longitude: field.longitude ?? null,
        });
        this.fieldDialogVisible.set(true);
    }

    saveField() {
        const farm = this.selectedFarm();
        if (!farm) return;

        const req = this.fieldForm();
        if (!req.name?.trim() || !req.crop?.trim()) {
            this.toast.add({
                severity: 'warn',
                summary: 'Campos obrigatórios',
                detail: 'Informe nome do talhão e cultura.',
            });
            return;
        }

        const mode = this.fieldDialogMode();
        const fieldId = this.fieldEditingId();

        this.loading.set(true);

        const payload: CreateFieldRequest = {
            name: req.name.trim(),
            crop: req.crop.trim(),
            boundaryDescription: req.boundaryDescription?.trim() || null,
            latitude: req.latitude ?? null,
            longitude: req.longitude ?? null,
        };

        const obs =
            mode === 'create'
                ? this.api.createField(farm.id, payload)
                : this.api.updateField(fieldId!, payload);

        obs.pipe(finalize(() => this.loading.set(false))).subscribe({
            next: () => {
                this.fieldDialogVisible.set(false);
                this.toast.add({
                    severity: 'success',
                    summary: 'Sucesso',
                    detail: mode === 'create' ? 'Talhão criado.' : 'Talhão atualizado.',
                });
                this.reload();
            },
            error: (err) =>
                this.toast.add({
                    severity: 'error',
                    summary: 'Erro',
                    detail: this.formatError(err),
                }),
        });
    }

    confirmDeleteField(field: FieldResponse) {
        this.confirm.confirm({
            header: 'Excluir talhão',
            message: `Excluir "${field.name}"?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Excluir',
            rejectLabel: 'Cancelar',
            accept: () => this.deleteField(field.id),
        });
    }

    private deleteField(fieldId: string) {
        this.loading.set(true);
        this.api
            .deleteField(fieldId)
            .pipe(finalize(() => this.loading.set(false)))
            .subscribe({
                next: () => {
                    this.toast.add({
                        severity: 'success',
                        summary: 'Excluído',
                        detail: 'Talhão removido.',
                    });
                    this.reload();
                },
                error: (err) =>
                    this.toast.add({
                        severity: 'error',
                        summary: 'Erro',
                        detail: this.formatError(err),
                    }),
            });
    }

    openDashboard(field: FieldResponse) {
        const farm = this.selectedFarm();
        this.router.navigate(['/dashboard'], {
            queryParams: { farmId: farm?.id, fieldId: field.id },
        });
    }

    private formatError(err: any): string {
        const status = err?.status;
        const msg = err?.error?.message || err?.message || 'Erro desconhecido';
        return status ? `[${status}] ${msg}` : msg;
    }
}
