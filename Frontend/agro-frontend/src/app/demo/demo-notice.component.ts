import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';
import { t } from '../i18n/i18n';

/** O aviso, em todas as páginas e sem fechar, de que isto é só uma demonstração. */
@Component({
  selector: 'app-demo-notice',
  templateUrl: './demo-notice.component.html',
  styleUrl: './demo-notice.component.scss',
  // Sem encapsulamento: o estilo também encaixa a tela abaixo do aviso.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'region', '[attr.aria-label]': 't().demo.label' },
})
export class DemoNoticeComponent {
  protected readonly t = t;
}
