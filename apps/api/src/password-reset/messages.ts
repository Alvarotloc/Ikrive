import type { Locale } from '@ikrive/shared';

interface ResetTexts {
  subject: string;
  intro: string;
  notice: string;
  ignore: string;
}

/** `Record<Locale, …>`: a new locale does not compile until it is translated. */
const TEXTS: Record<Locale, ResetTexts> = {
  es: {
    subject: 'Ikrive: restablece tu contraseña',
    intro:
      'Alguien ha pedido restablecer la contraseña de tu cuenta de Ikrive. Para elegir una nueva, abre este enlace:',
    notice:
      'Caduca en 1 hora y solo se puede usar una vez. Al cambiar la contraseña se cierra la sesión en todos tus dispositivos. Los tokens de API siguen funcionando: revísalos en Ajustes si crees que alguien ha entrado en tu cuenta.',
    ignore: 'Si no lo has pedido tú, ignora este correo: tu contraseña no cambia.',
  },
  en: {
    subject: 'Ikrive: reset your password',
    intro: 'Someone asked to reset the password of your Ikrive account. To choose a new one, open this link:',
    notice:
      'It expires in 1 hour and works only once. Changing the password signs you out on all your devices. API tokens keep working: review them in Settings if you think someone got into your account.',
    ignore: 'If it was not you, ignore this email: your password stays the same.',
  },
};

/**
 * Mail with the link to reset the password. Without the name of the account: anyone can sign up with
 * the address of someone else and choose that text.
 */
export function resetMessage(locale: Locale, link: string): { subject: string; text: string } {
  const { subject, intro, notice, ignore } = TEXTS[locale];
  return { subject, text: [intro, link, notice, ignore].join('\n\n') };
}
