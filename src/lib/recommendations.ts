import {
  AmbulanceRecommendation,
  Hospital,
  HospitalRecommendation,
  Unit,
  UnitCapability,
} from '../types/relay';

/**
 * Checks capability hierarchy (ALS can fulfill BLS; Trauma Support can fulfill ALS/BLS).
 */
export function unitMeetsCapability(unitCap: UnitCapability, requested: UnitCapability): boolean {
  if (requested === 'BLS') return true;
  if (requested === 'ALS') return unitCap === 'ALS' || unitCap === 'Trauma Support';
  return unitCap === 'Trauma Support';
}

export function recommendAmbulances(
  units: Unit[],
  requestedCapability: UnitCapability
): AmbulanceRecommendation[] {
  const eligible = units
    .filter(
      (u) =>
        u.status === 'available' &&
        u.road_access_ok &&
        unitMeetsCapability(u.capability, requestedCapability)
    )
    .sort((a, b) => a.travel_time_min - b.travel_time_min);

  const rankById = new Map<string, number>();
  eligible.forEach((u, idx) => rankById.set(u.id, idx + 1));

  return [...units]
    .sort((a, b) => a.travel_time_min - b.travel_time_min)
    .map((unit) => {
      const rank = rankById.get(unit.id) ?? null;

      if (unit.status !== 'available') {
        const statusText =
          unit.status === 'assigned'
            ? 'Already assigned. Exclude from the available list.'
            : `Currently ${unit.status.replace('_', ' ')}. Exclude from the available list.`;
        return {
          unit,
          eligible: false,
          rank: null,
          badge: 'Excluded' as const,
          reason: statusText,
        };
      }

      if (!unit.road_access_ok) {
        return {
          unit,
          eligible: false,
          rank: null,
          badge: 'Excluded' as const,
          reason: 'Road access blocked (simulated). Exclude until cleared.',
        };
      }

      if (!unitMeetsCapability(unit.capability, requestedCapability)) {
        return {
          unit,
          eligible: false,
          rank: null,
          badge: 'Excluded' as const,
          reason: `Capability ${unit.capability} does not meet requested ${requestedCapability}.`,
        };
      }

      if (rank === 1) {
        return {
          unit,
          eligible: true,
          rank,
          badge: 'Suggested first' as const,
          reason: 'Available and meets the requested capability. Suggest first.',
        };
      }

      return {
        unit,
        eligible: true,
        rank,
        badge: 'Backup' as const,
        reason: 'Available and suitable. Keep as a backup.',
      };
    });
}

export function isTimestampStale(isoString: string, maxAgeMinutes: number, nowMs: number = Date.now()): boolean {
  const updatedMs = new Date(isoString).getTime();
  if (Number.isNaN(updatedMs)) return true;
  return nowMs - updatedMs > maxAgeMinutes * 60_000;
}

export function recommendHospitals(
  hospitals: Hospital[],
  requiresTrauma: boolean,
  staleThresholdMinutes: number,
  nowMs: number = Date.now()
): {
  recommendations: HospitalRecommendation[];
  hasVerifiedMatch: boolean;
  needsVerification: boolean;
} {
  const sorted = [...hospitals].sort((a, b) => a.distance_km - b.distance_km);

  const recommendations: HospitalRecommendation[] = sorted.map((hospital) => {
    const isStale = isTimestampStale(hospital.last_updated_at, staleThresholdMinutes, nowMs);
    const traumaOk = !requiresTrauma || hospital.is_trauma_facility;
    const availOk = hospital.status === 'available';

    if (traumaOk && availOk) {
      if (isStale) {
        return {
          hospital,
          matchesRequirements: true,
          isStale: true,
          badge: 'Verify status',
          reason: 'Meets criteria, but status is outdated — verify with hospital before routing.',
        };
      }
      return {
        hospital,
        matchesRequirements: true,
        isStale: false,
        badge: 'Recommended match',
        reason: requiresTrauma
          ? 'Meets trauma facility and availability conditions.'
          : 'Available and closest matching facility.',
      };
    }

    const parts: string[] = [];
    if (!traumaOk) parts.push('Not a trauma facility');
    if (!availOk) parts.push('Currently unavailable');

    return {
      hospital,
      matchesRequirements: false,
      isStale,
      badge: 'Not eligible',
      reason: `${parts.join(' · ')}.`,
    };
  });

  const hasVerifiedMatch = recommendations.some((r) => r.matchesRequirements && !r.isStale);
  const needsVerification =
    !hasVerifiedMatch && recommendations.some((r) => r.matchesRequirements && r.isStale);

  return { recommendations, hasVerifiedMatch, needsVerification };
}
