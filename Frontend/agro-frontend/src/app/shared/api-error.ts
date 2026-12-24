import { HttpErrorResponse } from '@angular/common/http';

interface Problem {
  title?: string;
  detail?: string;
  errors?: Record<string, string[]>;
}

/** Mensagem em português para uma chamada que falhou. As APIs respondem com problem+json. */
export function describeError(err: unknown): string {
  if (!(err instanceof HttpErrorResponse)) return 'Erro inesperado.';
  if (err.status === 0) {
    return 'Sem resposta do servidor. Verifique a conexão e tente novamente.';
  }

  const message = messageOf(err.error, err.status);
  return message
    ? `${message} (erro ${err.status})`
    : `O servidor respondeu com erro ${err.status}.`;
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
