import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/page-header';
import { schedulesQuery } from '@/features/schedules/queries';
import { SuggestionsForm } from '@/features/schedules/suggestions-form';
import { settingsQuery } from '@/features/settings/queries';
import { vehicleTitle } from '@/features/vehicles/display';
import { vehicleQuery } from '@/features/vehicles/queries';

export const Route = createFileRoute('/_app/vehicles/$vehicleId/suggested-schedules')({
  // The settings too: the suggested intervals depend on the distance unit.
  loader: ({ context: { queryClient }, params: { vehicleId } }) =>
    Promise.all([
      queryClient.ensureQueryData(vehicleQuery(vehicleId)),
      queryClient.ensureQueryData(schedulesQuery(vehicleId)),
      queryClient.ensureQueryData(settingsQuery),
    ]),
  component: SuggestedSchedulesPage,
});

function SuggestedSchedulesPage() {
  const { t } = useTranslation();
  const navigate = Route.useNavigate();
  const { vehicleId } = Route.useParams();
  const { data: vehicle } = useSuspenseQuery(vehicleQuery(vehicleId));
  const { data: schedules } = useSuspenseQuery(schedulesQuery(vehicleId));

  return (
    <div className="reveal mx-auto grid w-full max-w-3xl gap-8">
      <PageHeader
        eyebrow={vehicleTitle(vehicle)}
        title={t('schedules.suggestions.title')}
        description={t('schedules.suggestions.description')}
      />
      <SuggestionsForm
        vehicle={vehicle}
        schedules={schedules}
        // Replaced, so going back does not return to a list already used.
        onDone={() => navigate({ to: '/vehicles/$vehicleId', params: { vehicleId }, replace: true })}
      />
    </div>
  );
}
