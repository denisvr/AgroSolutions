import { HttpErrorResponse } from '@angular/common/http';
import { language, t } from '../i18n/i18n';

interface Problem {
  title?: string;
  detail?: string;
  errors?: Record<string, string[]>;
}

/** Mensagem no idioma da tela para uma chamada que falhou. As APIs respondem com problem+json. */
export function describeError(err: unknown): string {
  const texts = t().errors;
  if (!(err instanceof HttpErrorResponse)) return texts.unexpected;
  if (err.status === 0) return texts.noResponse;

  // Os textos da API são em português (ou inglês): nos outros idiomas, vale o status.
  const byStatus: Record<number, string> = {
    400: texts.badRequest,
    401: texts.unauthorized,
    403: texts.forbidden,
    404: texts.notFound,
    409: texts.conflict,
    503: texts.unavailable,
  };
  const message =
    language() === 'pt' ? messageOf(err.error, err.status) : (byStatus[err.status] ?? '');
  return message ? texts.withStatus(message, err.status) : texts.server(err.status);
}

function messageOf(body: unknown, status: number): string {
  if (typeof body === 'string') {
    // Uma página de erro em HTML (um proxy, por exemplo) não ajuda quem lê.
    const text = body.trim();
    return text.startsWith('<') ? '' : text;
  }
  if (!body || typeof body !== 'object') return '';

  const problem = body as Problem;
  const invalid = status === 400 ? Object.values(problem.errors ?? {}).flat() : [];
  return [problem.detail ?? problem.title, ...invalid].filter(Boolean).join(' ');
}
