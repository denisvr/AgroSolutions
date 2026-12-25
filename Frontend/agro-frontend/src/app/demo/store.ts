// Tudo o que a demonstração guarda, só na memória: recarregar a página começa de novo.
import { Injectable } from '@angular/core';
import type { components as FarmApi } from '../api/farm';
import type { components as IngestionApi } from '../api/sensor-ingestion';
import data from './data.json';
import { FieldData, emptyData, ingest, iso } from './engine';
import { Sample, burst } from './scenarios';

export type Farm = FarmApi['schemas']['FarmWithFieldsResponse'];
export type Field = FarmApi['schemas']['FieldResponse'];
export type SensorKey = IngestionApi['schemas']['SensorKeyStatusResponse'];

export const DEMO_SENSOR_KEY = 'demo-key-it-does-not-work';

/** Quanto depois do 202 as leituras simuladas aparecem, para se ver o "processando" da tela. */
export const APPLY_DELAY_MS = 1500;

const DAY = 24 * 60 * 60_000;

/** Aleatório com semente: a primeira tela é sempre a mesma. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

@Injectable({ providedIn: 'root' })
export class DemoStore {
  farms: Farm[] = [];
  readonly keys = new Map<string, SensorKey>();
  private readonly fields = new Map<string, FieldData>();
  private readonly pending = new Map<string, ReturnType<typeof setTimeout>>();

  constructor() {
    const now = Date.now();
    const created = (days: number) => iso(now - days * DAY);
    const random = seeded(1);

    this.farms = data.farms.map(({ ageDays, fields, ...farm }) => ({
      ...farm,
      createdAtUtc: created(ageDays),
      fields: fields.map(({ ageDays, scenario, ...field }) => ({
        ...field,
        farmId: farm.id,
        createdAtUtc: created(ageDays),
      })),
    }));

    for (const { id, crop, scenario } of data.farms.flatMap((farm) => farm.fields)) {
      if (scenario) this.apply(id, crop, burst(scenario, 169, 3600, now, random));
    }
  }

  findField(fieldId: string): Field | undefined {
    return this.farms.flatMap((farm) => farm.fields).find((field) => field.id === fieldId);
  }

  data(fieldId: string): FieldData {
    let found = this.fields.get(fieldId);
    if (!found) this.fields.set(fieldId, (found = emptyData()));
    return found;
  }

  hasReadings(fieldId: string): boolean {
    return this.pending.has(fieldId) || this.data(fieldId).readings.length > 0;
  }

  /** Substitui as leituras e os alertas do talhão, pouco depois de responder. */
  simulate(fieldId: string, samples: Sample[]): void {
    this.cancel(fieldId);
    this.pending.set(
      fieldId,
      setTimeout(() => {
        this.pending.delete(fieldId);
        const field = this.findField(fieldId);
        if (!field) return;

        this.fields.delete(fieldId);
        this.apply(fieldId, field.crop, samples);
      }, APPLY_DELAY_MS),
    );
  }

  forget(fieldId: string): void {
    this.cancel(fieldId);
    this.fields.delete(fieldId);
    this.keys.delete(fieldId);
  }

  private cancel(fieldId: string): void {
    clearTimeout(this.pending.get(fieldId));
    this.pending.delete(fieldId);
  }

  private apply(fieldId: string, crop: string, samples: Sample[]): void {
    const field = this.data(fieldId);
    const receivedAt = Date.now();
    for (const sample of samples) {
      ingest(field, { id: crypto.randomUUID(), receivedAt, ...sample }, crop);
    }
  }
}
