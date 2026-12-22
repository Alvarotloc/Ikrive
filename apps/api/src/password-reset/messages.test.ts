import { describe, expect, it } from 'vitest';
import { resetMessage } from './messages';

const LINK = 'https://ikrive.example.com/reset-password#token=abc';

describe('resetMessage', () => {
  it.each([
    [
      'es',
      'Ikrive: restablece tu contraseña',
      'Caduca en 1 hora y solo se puede usar una vez.',
      'Si no lo has pedido tú, ignora este correo: tu contraseña no cambia.',
    ],
    [
      'en',
      'Ikrive: reset your password',
      'It expires in 1 hour and works only once.',
      'If it was not you, ignore this email: your password stays the same.',
    ],
  ] as const)(
    'has the link, the expiry and what to do if it was not asked for: %s',
    (locale, subject, expiry, ignore) => {
      const message = resetMessage(locale, LINK);
      expect(message.subject).toBe(subject);
      // On its own line: nothing around it can end up in the link.
      expect(message.text.split('\n')).toContain(LINK);
      expect(message.text).toContain(expiry);
      expect(message.text.endsWith(ignore)).toBe(true);
    },
  );
});
