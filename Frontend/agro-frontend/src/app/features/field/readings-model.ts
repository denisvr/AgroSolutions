import { numberText } from '../../shared/field-state';
import { t } from '../../i18n/i18n';

// Regras da aba de leituras, sem Angular. As datas são as do relógio de quem olha a tela.

const localDay = (day: string, addDays = 0) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date + addDays);
};

/** Do começo do primeiro dia ao último instante do último, para pedir em UTC. */
export function dayRange(from: string, to: string) {
  return {
    fromUtc: from ? localDay(from) : null,
    toUtc: to ? new Date(localDay(to, 1).getTime() - 1) : null,
  };
}

/** Tempo entre a medição e a chegada da leitura. */
export function delayText(measuredAtUtc: string, receivedAtUtc: string): string {
  const seconds = Math.max(
    0,
    Math.round((Date.parse(receivedAtUtc) - Date.parse(measuredAtUtc)) / 1000),
  );
  if (seconds < 60) return `${seconds} s`;

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;

  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h` : t().time.days(numberText(Math.floor(hours / 24)));
}
