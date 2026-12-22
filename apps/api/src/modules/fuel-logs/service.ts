import {
  type CreateFuelLog,
  computedFuelPriceIssue,
  defaultFuelEnergy,
  editedFuelPrices,
  type FuelEnergy,
  type FuelLog,
  type FuelType,
  fuelEnergyIssue,
  fuelReadingChange,
  odometerConflictMessage,
  todayIn,
  type UpdateFuelLog,
  validateOdometerWrite,
} from '@ikrive/shared';
import { AppError, BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import type { SettingsService } from '../settings/service';
import type { VehiclesRepository } from '../vehicles/repository';
import type { FuelLogRow, FuelLogsRepository } from './repository';

interface FuelLogsServiceDeps {
  repo: FuelLogsRepository;
  vehicles: VehiclesRepository;
  settings: SettingsService;
}

const toDto = (row: FuelLogRow): FuelLog => {
  const { odometerReadingId: _odometerReadingId, createdAt, updatedAt, ...fields } = row;
  return { ...fields, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
};

export function createFuelLogsService({ repo, vehicles, settings }: FuelLogsServiceDeps) {
  /** Ownership check: other users' vehicles are reported as missing so their ids are not disclosed. */
  const requireVehicle = (userId: string, vehicleId: string) => {
    const vehicle = vehicles.findOwned(userId, vehicleId);
    if (!vehicle) throw new NotFoundError('Vehicle not found');
    return vehicle;
  };

  const checkEnergy = (fuelType: FuelType, energy: FuelEnergy | undefined) => {
    const issue = fuelEnergyIssue(fuelType, energy);
    if (issue) throw new AppError(400, 'Validation failed', issue.message, [issue]);
  };

  const requireLog = (userId: string, vehicleId: string, logId: string) => {
    requireVehicle(userId, vehicleId);
    const log = repo.find(vehicleId, logId);
    if (!log) throw new NotFoundError('Fuel log not found');
    return log;
  };

  /**
   * Validates the resulting date and odometer before anything is written. The log's own linked
   * reading is left out of the comparison, so moving it does not conflict with its previous value.
   */
  const validate = (
    userId: string,
    vehicleId: string,
    { date, odometer }: { date: string; odometer: number },
    ownReadingId: string | null = null,
  ) => {
    const error = validateOdometerWrite({
      readings: vehicles.listReadings(vehicleId),
      ownReadingId,
      date,
      odometer,
      today: todayIn(settings.get(userId).timezone),
    });
    if (error?.kind === 'future_date') throw new BadRequestError('The fuel log date cannot be in the future');
    if (error?.kind === 'conflict') throw new ConflictError(odometerConflictMessage(error.conflict));
  };

  return {
    list(userId: string, vehicleId: string): FuelLog[] {
      requireVehicle(userId, vehicleId);
      return repo.listByVehicle(vehicleId).map(toDto);
    },

    get(userId: string, vehicleId: string, logId: string): FuelLog {
      return toDto(requireLog(userId, vehicleId, logId));
    },

    create(userId: string, vehicleId: string, input: CreateFuelLog): FuelLog {
      const { fuelType } = requireVehicle(userId, vehicleId);
      checkEnergy(fuelType, input.energy);
      validate(userId, vehicleId, input);
      const energy = input.energy ?? defaultFuelEnergy(fuelType);
      return toDto(repo.create({ ...input, energy, vehicleId }, { date: input.date, value: input.odometer }));
    },

    update(userId: string, vehicleId: string, logId: string, input: UpdateFuelLog): FuelLog {
      const { fuelType } = requireVehicle(userId, vehicleId);
      const log = requireLog(userId, vehicleId, logId);
      checkEnergy(fuelType, input.energy);
      const prices = editedFuelPrices(log, input);
      const issue = computedFuelPriceIssue(input, prices);
      if (issue) throw new AppError(400, 'Validation failed', issue.message, [issue]);
      const date = input.date ?? log.date;
      const odometer = input.odometer ?? log.odometer;
      validate(userId, vehicleId, { date, odometer }, log.odometerReadingId);
      const reading = fuelReadingChange(log, input);
      return toDto(repo.update(log, { ...input, ...prices }, reading));
    },

    remove(userId: string, vehicleId: string, logId: string) {
      repo.delete(requireLog(userId, vehicleId, logId));
    },
  };
}

export type FuelLogsService = ReturnType<typeof createFuelLogsService>;
