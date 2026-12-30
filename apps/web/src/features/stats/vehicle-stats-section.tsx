import { defaultFuelEnergy, type Vehicle } from '@ikrive/shared';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Metric } from '@/features/vehicles/dossier';
import { statsQuery } from './queries';
import { StatsCharts } from './stats-charts';
import { useStatsFormat } from './use-stats-format';

/** Key figures and charts over the vehicle's whole history. Missing data shows "—" and what is needed. */
export function VehicleStatsSection({ vehicle }: { vehicle: Pick<Vehicle, 'id' | 'fuelType'> }) {
  const { t } = useTranslation();
  const { data: stats } = useSuspenseQuery(statsQuery(vehicle.id));
  const { distance, consumption, byEnergy, costPerDistance, spending } = stats;
  // The breakdown decides, not the fuel type: the statistics may be older than a change of type.
  const format = useStatsFormat(byEnergy ? 'fuel' : defaultFuelEnergy(vehicle.fuelType));
  const electricFormat = useStatsFormat('electricity');
  const unit = format.distanceUnit;
  const costOrDash = (value: number | null) => (value === null ? '—' : format.costPerDistance(value));
  const hasPurchase = spending.purchase !== null;
  const totalCostContext = byEnergy
    ? hasPurchase
      ? 'phev'
      : 'phevNoPurchase'
    : hasPurchase
      ? undefined
      : 'noPurchase';

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('stats.title')}</CardTitle>
        <CardDescription>{t('stats.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Metric
            label={t('stats.metrics.perYear')}
            value={distance.perYear === null ? '—' : format.distance(distance.perYear)}
            hint={distance.perYear === null ? t('stats.pending.perYear') : undefined}
          />
          {byEnergy ? (
            <>
              <Metric
                label={t('stats.metrics.consumptionFuel')}
                value={
                  byEnergy.fuel.consumption === null ? '—' : format.consumption(byEnergy.fuel.consumption)
                }
                hint={
                  byEnergy.fuel.consumption === null
                    ? t('stats.pending.consumption')
                    : t('stats.metrics.consumptionBasis')
                }
              />
              <Metric
                label={t('stats.metrics.consumptionElectricity')}
                value={
                  byEnergy.electricity.consumption === null
                    ? '—'
                    : electricFormat.consumption(byEnergy.electricity.consumption)
                }
                hint={
                  byEnergy.electricity.consumption === null
                    ? t('stats.pending.consumptionElectricity')
                    : t('stats.metrics.consumptionBasis')
                }
              />
            </>
          ) : (
            <Metric
              label={t('stats.metrics.consumption')}
              value={consumption.average === null ? '—' : format.consumption(consumption.average)}
              hint={consumption.average === null ? t('stats.pending.consumption') : undefined}
            />
          )}
          <Metric
            label={
              byEnergy
                ? t('stats.metrics.energyCostPerDistance', { unit })
                : t('stats.metrics.fuelCostPerDistance', { unit })
            }
            value={costOrDash(costPerDistance.fuel)}
            hint={
              costPerDistance.fuel === null
                ? t('stats.pending.costPerDistance')
                : byEnergy
                  ? t('stats.metrics.energyCostHint', {
                      fuel: costOrDash(byEnergy.fuel.costPerDistance),
                      electricity: costOrDash(byEnergy.electricity.costPerDistance),
                    })
                  : undefined
            }
          />
          <Metric
            label={t('stats.metrics.maintenanceCostPerDistance', { unit })}
            value={costOrDash(costPerDistance.maintenance)}
            hint={costPerDistance.maintenance === null ? t('stats.pending.costPerDistance') : undefined}
          />
          <Metric
            label={t('stats.metrics.expensesCostPerDistance', { unit })}
            value={costOrDash(costPerDistance.expenses)}
            hint={costPerDistance.expenses === null ? t('stats.pending.costPerDistance') : undefined}
          />
          <Metric
            label={t('stats.metrics.totalCost')}
            value={format.money(spending.total)}
            hint={t('stats.metrics.totalCostHint', {
              context: totalCostContext,
              purchase: spending.purchase === null ? undefined : format.money(spending.purchase),
              fuel: format.money(byEnergy ? byEnergy.fuel.spending : spending.fuel),
              electricity: byEnergy ? format.money(byEnergy.electricity.spending) : undefined,
              maintenance: format.money(spending.maintenance),
              expenses: format.money(spending.expenses),
            })}
          />
        </div>
        <StatsCharts stats={stats} fuelType={vehicle.fuelType} />
      </CardContent>
    </Card>
  );
}
