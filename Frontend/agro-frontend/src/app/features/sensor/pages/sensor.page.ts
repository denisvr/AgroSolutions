import { CommonModule } from '@angular/common';
import { Component, computed, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CardModule } from 'primeng/card';
import { TableModule, TableLazyLoadEvent } from 'primeng/table';
import { ToolbarModule } from 'primeng/toolbar';
import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { ReadingsSort, SensorApiService } from '../api/sensor.service';
import { ReadingResponse } from '../api/sensor.models';
import { FarmApiService } from '../../farm/api/farm.service';

interface FieldPick {
  farmId: string;
  farmName: string;
  fieldId: string;
  fieldName: string;
  label: string;
}

type SortField = 'measuredAtUtc' | 'receivedAtUtc';

@Component({
  standalone: true,
  selector: 'app-sensor-page',
  imports: [
    CommonModule,
    FormsModule,
    ToolbarModule,
    CardModule,
    TableModule,
    SelectModule,
    DatePickerModule,
    ButtonModule,
    TagModule,
  ],
  templateUrl: './sensor.page.html',
  styleUrl: './sensor.page.scss',
})
export class SensorPage {
  fieldOptions = signal<FieldPick[]>([]);
  selectedField = signal<FieldPick | null>(null);

  fromDate = signal<Date | null>(null);
  toDate = signal<Date | null>(null);

  first = signal(0);
  pageSize = signal(10);
  page = computed(() => Math.floor(this.first() / this.pageSize()) + 1);

  total = signal(0);

  loading = signal(false);
  readings = signal<ReadingResponse[]>([]);

  latest = signal<ReadingResponse | null>(null);

  lastMeasured = computed(() => this.latest()?.measuredAtUtc ?? null);
  lastReceived = computed(() => this.latest()?.receivedAtUtc ?? null);
  lastSoil = computed(() => this.latest()?.soilMoisturePercent ?? null);
  lastTemp = computed(() => this.latest()?.temperatureC ?? null);

  sortField = signal<SortField>('measuredAtUtc');
  sortOrder = signal<1 | -1>(-1);

  constructor(
    private api: SensorApiService,
    private farmsApi: FarmApiService
  ) {
    this.loadFields();

    effect(() => {
      const f = this.selectedField();
      if (!f) return;

      this.first.set(0);
      this.loadLatest();
      this.loadPage(1, this.pageSize(), this.buildSort());
    });
  }

  loadFields() {
    this.farmsApi.getAllWithFields().subscribe({
      next: (farms: any[]) => {
        const picks: FieldPick[] = (farms ?? []).flatMap(f =>
          (f.fields ?? []).map((fld: any) => ({
            farmId: f.id,
            farmName: f.name,
            fieldId: fld.id,
            fieldName: fld.name,
            label: `${f.name} / ${fld.name}`,
          }))
        );

        this.fieldOptions.set(picks);
        this.selectedField.set(picks[0] ?? null);
      },
      error: () => { }
    });
  }

  onFieldChange(pick: FieldPick | null) {
    this.selectedField.set(pick);
  }

  onPageSizeChange(size: number) {
    this.pageSize.set(size);
    this.first.set(0);
    this.loadLatest();
    this.loadPage(1, size, this.buildSort());
  }

  onLazyLoad(e: TableLazyLoadEvent) {
    const first = Number(e.first ?? 0);
    const rows = Number(e.rows ?? this.pageSize());

    const rawSortField = (e.sortField as string | undefined | null) ?? this.sortField();
    const sf: SortField = rawSortField === 'receivedAtUtc' ? 'receivedAtUtc' : 'measuredAtUtc';

    const rawOrder = Number(e.sortOrder ?? this.sortOrder());
    const so: 1 | -1 = rawOrder === 1 ? 1 : -1;

    this.first.set(first);
    this.pageSize.set(rows);
    this.sortField.set(sf);
    this.sortOrder.set(so);

    const page = Math.floor(first / rows) + 1;

    this.loadPage(page, rows, this.buildSort());
  }

  clearDates() {
    this.fromDate.set(null);
    this.toDate.set(null);
    this.first.set(0);

    this.loadLatest();
    this.loadPage(1, this.pageSize(), this.buildSort());
  }

  refresh() {
    this.loadLatest();
    this.loadPage(this.page(), this.pageSize(), this.buildSort());
  }

  private loadPage(page: number, pageSize: number, sort: ReadingsSort) {
    const f = this.selectedField();
    if (!f) return;

    this.loading.set(true);

    this.api.getReadingsByFieldPaged({
      fieldId: f.fieldId,
      fromUtc: this.fromDate(),
      toUtc: this.toDate(),
      page,
      pageSize,
      sort,
    }).subscribe({
      next: (res) => {
        this.readings.set(res.items ?? []);
        this.total.set(res.total ?? 0);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  private loadLatest() {
    const f = this.selectedField();
    if (!f) return;

    this.api.getReadingsByFieldPaged({
      fieldId: f.fieldId,
      fromUtc: this.fromDate(),
      toUtc: this.toDate(),
      page: 1,
      pageSize: 1,
      sort: 'MeasuredAtDesc',
    }).subscribe({
      next: res => this.latest.set(res.items?.[0] ?? null),
      error: () => this.latest.set(null),
    });
  }

  private buildSort(): ReadingsSort {
    const sf = this.sortField();
    const asc = this.sortOrder() === 1;

    if (sf === 'receivedAtUtc') return asc ? 'ReceivedAtAsc' : 'ReceivedAtDesc';
    return asc ? 'MeasuredAtAsc' : 'MeasuredAtDesc';
  }

  formatUtc(iso: string | null | undefined): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString();
  }

  delaySeconds(r: ReadingResponse): number {
    const measured = new Date(r.measuredAtUtc).getTime();
    const received = new Date(r.receivedAtUtc).getTime();
    const diffMs = Math.max(0, received - measured);
    return Math.round(diffMs / 1000);
  }

  signalStatus = computed(() => {
    const lastRecv = this.lastReceived();
    if (!lastRecv) return 'Offline';

    const ageSec = (Date.now() - new Date(lastRecv).getTime()) / 1000;

    if (ageSec <= 10 * 60) return 'Online';
    if (ageSec <= 60 * 60) return 'Atrasado';
    return 'Offline';
  });

  statusSeverity = computed(() => {
    const s = this.signalStatus();
    if (s === 'Online') return 'success';
    if (s === 'Atrasado') return 'warn';
    return 'danger';
  });
}
