import { FarmWithFieldsResponse } from '../features/farm/api/farm.models';
import { positionOf } from './field-state';

/** O talhão, a fazenda dele e onde fica (a posição da fazenda se o talhão não tiver). */
export function findField(farms: FarmWithFieldsResponse[] | null, fieldId: string) {
  for (const farm of farms ?? []) {
    const field = farm.fields.find((f) => f.id === fieldId);
    if (field) return { farm, field, position: positionOf(field) ?? positionOf(farm) };
  }
  return null;
}

/** Nome do talhão e da fazenda pelo id do talhão. */
export function fieldNames(farms: FarmWithFieldsResponse[] | null) {
  return new Map(
    (farms ?? []).flatMap((farm) =>
      farm.fields.map((f) => [f.id, { field: f.name, farm: farm.name }] as const),
    ),
  );
}
