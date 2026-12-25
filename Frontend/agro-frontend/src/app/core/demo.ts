import { InjectionToken, Type } from '@angular/core';

/** Só o build "demo" o fornece: o aviso mostrado em todas as páginas. */
export const DEMO = new InjectionToken<Type<unknown>>('DEMO');
