import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { authConfigQuery } from '@/features/oidc/queries';

/**
 * «He olvidado mi contraseña» under the password, only when the server can mail the link. Nothing while the
 * config loads or when it fails, like `OidcLoginButton`: the form never waits for it.
 */
export function ForgotPasswordLink() {
  const { t } = useTranslation();
  const { data } = useQuery(authConfigQuery);
  if (!data?.passwordReset) return null;

  return (
    <p className="text-sm">
      <Link to="/forgot-password" className="font-semibold underline-offset-4 hover:underline">
        {t('auth.forgot.link')}
      </Link>
    </p>
  );
}
