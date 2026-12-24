import { FieldStatusResponse } from '../alerts/api/alerts.models';
import { FarmWithFieldsResponse } from '../farm/api/farm.models';
import { buildRows, hasNoReadings } from '../map/map-model';

/**
 * O talhão que o painel abre: o último da sessão, se ainda existe, senão o que mais precisa de
 * atenção. Nulo quando não há o que mostrar (sem talhões, ou nenhum com leituras): vai-se ao mapa.
 */
export function homeField(
  farms: FarmWithFieldsResponse[],
  statuses: FieldStatusResponse[] | null,
  last: string | null,
  now: Date,
): string | null {
  const rows = buildRows(farms, statuses, now);
  if (!rows.length || hasNoReadings(rows)) return null;
  if (rows.some((row) => row.fieldId === last)) return last;
  // Sem os estados não se sabe qual é o pior: o primeiro, na ordem das fazendas.
  return statuses ? rows[0].fieldId : farms.flatMap((farm) => farm.fields)[0].id;
}
