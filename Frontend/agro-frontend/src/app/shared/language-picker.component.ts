import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LANGUAGES, Language, language, setLanguage, t } from '../i18n/i18n';

/** O seletor de idioma, no menu e na tela de entrada. Cada nome vai no próprio idioma. */
@Component({
  selector: 'app-language-picker',
  template: `
    <select #picker [attr.aria-label]="t().common.language" (change)="select(picker.value)">
      @for (code of codes; track code) {
        <option
          [value]="code"
          [attr.lang]="languages[code].locale"
          [selected]="code === language()"
        >
          {{ languages[code].name }}
        </option>
      }
    </select>
  `,
  styles: `
    select {
      min-height: 44px;
      max-width: 100%;
    }

    :host-context(.account) select {
      border-color: var(--rail-active);
      background: var(--rail);
      color: var(--rail-text);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanguagePickerComponent {
  protected readonly t = t;
  protected readonly language = language;
  protected readonly languages = LANGUAGES;
  protected readonly codes = Object.keys(LANGUAGES) as Language[];

  protected select(code: string) {
    setLanguage(code as Language);
  }
}
