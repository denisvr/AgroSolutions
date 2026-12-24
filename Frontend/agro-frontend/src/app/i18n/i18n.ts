import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';
import localeFr from '@angular/common/locales/fr';
import localePt from '@angular/common/locales/pt';
import { computed, signal } from '@angular/core';

import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { Messages, pt } from './pt';

// O idioma da tela: um sinal, para que templates e computeds se atualizem sozinhos.

registerLocaleData(localePt, 'pt-BR');
registerLocaleData(localeEs, 'es');
registerLocaleData(localeFr, 'fr-FR');

export type Language = 'pt' | 'en' | 'es' | 'fr';

export const LANGUAGES: Record<Language, { name: string; locale: string; messages: Messages }> = {
  pt: { name: 'Português', locale: 'pt-BR', messages: pt },
  en: { name: 'English', locale: 'en-US', messages: en },
  es: { name: 'Español', locale: 'es', messages: es },
  fr: { name: 'Français', locale: 'fr-FR', messages: fr },
};

const STORAGE_KEY = 'agro.language';
const isLanguage = (value: string): value is Language => Object.hasOwn(LANGUAGES, value);

/** A escolha salva; senão, o primeiro idioma do navegador que o app fala; senão, inglês. */
export function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && isLanguage(saved)) return saved;
  } catch {
    // Sem armazenamento (modo privado): vale o idioma do navegador.
  }
  for (const tag of navigator.languages) {
    const prefix = tag.split('-')[0].toLowerCase();
    if (isLanguage(prefix)) return prefix;
  }
  return 'en';
}

const current = signal<Language>(initialLanguage());

export const language = current.asReadonly();
export const t = computed(() => LANGUAGES[current()].messages);
export const locale = () => LANGUAGES[current()].locale;

const markDocument = () => (document.documentElement.lang = locale());
markDocument();

export function setLanguage(next: Language): void {
  current.set(next);
  markDocument();
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Sem armazenamento, a escolha dura até a página fechar.
  }
}
