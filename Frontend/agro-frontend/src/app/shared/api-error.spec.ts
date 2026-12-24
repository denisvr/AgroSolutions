import { HttpErrorResponse } from '@angular/common/http';
import { describeError } from './api-error';

const failure = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

describe('describeError', () => {
  it('reads the detail or the title of problem+json', () => {
    expect(describeError(failure(500, { title: 'Error', detail: 'Database is down.' }))).toBe(
      'Database is down. (erro 500)',
    );
    expect(describeError(failure(404, { title: 'Not Found' }))).toBe('Not Found (erro 404)');
  });

  it('adds the validation messages of a 400', () => {
    const body = {
      title: 'Invalid.',
      errors: { count: ['Count too big.'], fieldId: ['Required.'] },
    };

    expect(describeError(failure(400, body))).toBe('Invalid. Count too big. Required. (erro 400)');
  });

  it('accepts plain text and empty bodies', () => {
    expect(describeError(failure(404, 'Weather unavailable'))).toBe(
      'Weather unavailable (erro 404)',
    );
    expect(describeError(failure(500, null))).toBe('O servidor respondeu com erro 500.');
    expect(describeError(failure(502, '<html>Bad Gateway</html>'))).toBe(
      'O servidor respondeu com erro 502.',
    );
  });

  it('says when the server did not answer, without the technical message', () => {
    expect(describeError(failure(0, new ProgressEvent('error')))).toContain('Sem resposta');
    expect(describeError(new Error('boom'))).toBe('Erro inesperado.');
  });
});
