import { Injectable } from '@angular/core';

/** O último talhão aberto nesta sessão, só na memória: o painel volta a ele. */
@Injectable({ providedIn: 'root' })
export class LastField {
  id: string | null = null;
}
