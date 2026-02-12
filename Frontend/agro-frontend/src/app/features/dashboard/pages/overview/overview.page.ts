import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FarmApiService } from '../../../farm/api/farm.service';
import { FarmResponse } from '../../../farm/api/farm.models';

import { CardModule } from 'primeng/card';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';

@Component({
  standalone: true,
  selector: 'overview-page',
  imports: [
    CommonModule,
    CardModule,
    ButtonModule,
    TableModule,
    SkeletonModule,
    TagModule,
  ],
  templateUrl: './overview.page.html',
  styleUrl: './overview.page.scss',
})
export class OverviewPage {
  farms: FarmResponse[] = [];
  loading = false;
  error: string | null = null;

  lastSync = '—';

  constructor(private farmApi: FarmApiService) { }

  get farmsCount(): number {
    return this.farms.length;
  }

  ngAfterViewInit() {
    this.loadFarms();
  }
  
  loadFarms() {
    this.loading = true;
    this.error = null;

    this.farmApi.getFarms().subscribe({
      next: (data) => {
        this.farms = data ?? [];
        this.lastSync = new Date().toLocaleString();
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.error = this.formatError(err);
      },
    });
  }

  private formatError(err: any): string {
    const status = err?.status;
    const msg = err?.error?.message || err?.message || 'Erro desconhecido';
    return status ? `[${status}] ${msg}` : `${msg}`;
  }
}
