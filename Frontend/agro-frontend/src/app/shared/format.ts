import { formatDate } from '@angular/common';
import { locale, t } from '../i18n/i18n';

// Datas e horas no formato do idioma da tela.

type Value = string | Date;

export const dayTime = (value: Value) => formatDate(value, t().formats.dayTime, locale());
export const dateTime = (value: Value) => formatDate(value, t().formats.dateTime, locale());
export const clock = (value: Value) => formatDate(value, t().formats.time, locale());
