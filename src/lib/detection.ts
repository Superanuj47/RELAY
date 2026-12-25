import { DetectionEvaluation, SensorEventInput, SignalCheckResult } from '../types/relay';

/**
 * Invented demo thresholds solely to illustrate multi-signal window checks.
 * They do NOT establish real crash thresholds or clinical accuracy.
 */
const DEMO_THRESHOLDS = {
  strongJoltG: 3.0,
  unusualRotationDps: 60,
  sharpSpeedDropKmh: 25,
  sustainedStopSeconds: 8,
};

/**
 * Evaluates a unified SensorEventInput across accelerometer, gyroscope, GPS,
 * and motion over time. Missing readings are always marked "unknown" — never zero.
 */
export function evaluateSensorWindow(input: SensorEventInput, scenarioId?: string | null): DetectionEvaluation {
  if (input.source === 'manual_sos') {
    const hasGps = input.lat !== null && input.lng !== null;
    return {
      outcome: 'manual_sos',
      headline: 'Manual SOS — timer bypassed',
      reason: 'Driver explicitly requested help. Manual SOS opens a case immediately even when sensor input is missing.',
      shouldPromptSafetyCheck: false,
      isPossibleMiss: false,
      checks: [
        {
          id: 'jolt',
          label: 'Accelerometer',
          status: input.acceleration_g === null ? 'unknown' : input.acceleration_g >= DEMO_THRESHOLDS.strongJoltG ? 'pass' : 'fail',
          reading: input.acceleration_g === null ? 'Unknown (missing)' : `${input.acceleration_g.toFixed(1)} g`,
          detail: 'Not required for Manual SOS.',
          requiredForAutoPrompt: false,
        },
        {
          id: 'rotation',
          label: 'Gyroscope',
          status: input.rotation_dps === null ? 'unknown' : input.rotation_dps >= DEMO_THRESHOLDS.unusualRotationDps ? 'pass' : 'fail',
          reading: input.rotation_dps === null ? 'Unknown (missing)' : `${Math.round(input.rotation_dps)} °/s`,
          detail: 'Supporting evidence only; phone can rotate independently.',
          requiredForAutoPrompt: false,
        },
        {
          id: 'speed_drop',
          label: 'GPS speed change',
          status:
            input.speed_before_kmh === null || input.speed_after_kmh === null
              ? 'unknown'
              : input.speed_before_kmh - input.speed_after_kmh >= DEMO_THRESHOLDS.sharpSpeedDropKmh
              ? 'pass'
              : 'fail',
          reading:
            input.speed_before_kmh === null || input.speed_after_kmh === null
              ? 'Unknown (missing)'
              : `${input.speed_before_kmh} → ${input.speed_after_kmh} km/h`,
          detail: 'Missing speed is never assumed to be zero.',
          requiredForAutoPrompt: false,
        },
        {
          id: 'sustained_stop',
          label: 'Motion over time',
          status: input.stop_duration_s === null ? 'unknown' : input.stop_duration_s >= DEMO_THRESHOLDS.sustainedStopSeconds ? 'pass' : 'fail',
          reading: input.stop_duration_s === null ? 'Unknown (missing)' : `${input.stop_duration_s}s stopped`,
          detail: 'Manual SOS does not wait for a sustained stop.',
          requiredForAutoPrompt: false,
        },
        {
          id: 'gps_fix',
          label: 'Location fix',
          status: hasGps ? 'pass' : 'unknown',
          reading: hasGps
            ? `±${input.gps_accuracy_m ?? '?'} m`
            : 'Unknown (allow manual correction)',
          detail: hasGps
            ? 'Last fix attached with accuracy and timestamp.'
            : 'Location missing; operator can pin manually in Control Room.',
          requiredForAutoPrompt: false,
        },
      ],
    };
  }

  const joltCheck: SignalCheckResult = (() => {
    if (input.acceleration_g === null) {
      return {
        id: 'jolt',
        label: 'Accelerometer jolt',
        status: 'unknown',
        reading: 'Unknown (no data)',
        detail: 'Missing acceleration treated as unknown.',
        requiredForAutoPrompt: true,
      };
    }
    const strong = input.acceleration_g >= DEMO_THRESHOLDS.strongJoltG;
    return {
      id: 'jolt',
      label: 'Accelerometer jolt',
      status: strong ? 'pass' : 'fail',
      reading: `${input.acceleration_g.toFixed(1)} g`,
      detail: strong
        ? `Strong jolt (≥ ${DEMO_THRESHOLDS.strongJoltG.toFixed(1)} g demo threshold). Note: dropped phone can also spike.`
        : `Small jolt (< ${DEMO_THRESHOLDS.strongJoltG.toFixed(1)} g demo threshold).`,
      requiredForAutoPrompt: true,
    };
  })();

  const rotationCheck: SignalCheckResult = (() => {
    if (input.rotation_dps === null) {
      return {
        id: 'rotation',
        label: 'Gyroscope rotation',
        status: 'unknown',
        reading: 'Unknown (no data)',
        detail: 'Supporting evidence only.',
        requiredForAutoPrompt: false,
      };
    }
    const unusual = input.rotation_dps >= DEMO_THRESHOLDS.unusualRotationDps;
    return {
      id: 'rotation',
      label: 'Gyroscope rotation',
      status: unusual ? 'pass' : 'fail',
      reading: `${Math.round(input.rotation_dps)} °/s`,
      detail: unusual
        ? 'Unusual rotation recorded (supporting evidence; phone may rotate independently).'
        : 'Normal rotation range.',
      requiredForAutoPrompt: false,
    };
  })();

  const speedDropCheck: SignalCheckResult = (() => {
    if (input.speed_before_kmh === null || input.speed_after_kmh === null) {
      return {
        id: 'speed_drop',
        label: 'GPS speed change',
        status: 'unknown',
        reading: 'Unknown (missing speed)',
        detail: 'Missing GPS speed is treated as unknown, never zero.',
        requiredForAutoPrompt: true,
      };
    }
    const drop = input.speed_before_kmh - input.speed_after_kmh;
    const sharp = drop >= DEMO_THRESHOLDS.sharpSpeedDropKmh;
    return {
      id: 'speed_drop',
      label: 'GPS speed change',
      status: sharp ? 'pass' : 'fail',
      reading: `${input.speed_before_kmh} → ${input.speed_after_kmh} km/h (−${drop})`,
      detail: sharp
        ? `Sharp speed drop (≥ ${DEMO_THRESHOLDS.sharpSpeedDropKmh} km/h demo rule).`
        : 'Vehicle kept moving; no sharp drop.',
      requiredForAutoPrompt: true,
    };
  })();

  const stopCheck: SignalCheckResult = (() => {
    if (input.stop_duration_s === null) {
      return {
        id: 'sustained_stop',
        label: 'Motion over time',
        status: 'unknown',
        reading: 'Unknown (no data)',
        detail: 'Cannot assume stopped when motion stream is missing.',
        requiredForAutoPrompt: true,
      };
    }
    const sustained = input.stop_duration_s >= DEMO_THRESHOLDS.sustainedStopSeconds;
    return {
      id: 'sustained_stop',
      label: 'Motion over time',
      status: sustained ? 'pass' : 'fail',
      reading: `${input.stop_duration_s}s stopped`,
      detail: sustained
        ? `Sustained stop (≥ ${DEMO_THRESHOLDS.sustainedStopSeconds}s demo rule).`
        : 'Movement continued after the jolt.',
      requiredForAutoPrompt: true,
    };
  })();

  const gpsCheck: SignalCheckResult = {
    id: 'gps_fix',
    label: 'GPS fix quality',
    status: input.lat !== null && input.lng !== null ? 'pass' : 'unknown',
    reading: input.lat !== null && input.lng !== null
      ? `±${input.gps_accuracy_m ?? '?'} m`
      : 'Unknown (no fix)',
    detail: input.lat !== null && input.lng !== null
      ? 'Fix available with timestamp and accuracy.'
      : 'Location unavailable; allow manual correction if case opens.',
    requiredForAutoPrompt: false,
  };

  const checks = [joltCheck, rotationCheck, speedDropCheck, stopCheck, gpsCheck];

  // Require ALL three core rules together: strong jolt + sharp speed drop + sustained stop
  if (joltCheck.status === 'pass' && speedDropCheck.status === 'pass' && stopCheck.status === 'pass') {
    return {
      outcome: 'auto_prompt',
      headline: 'Safety check triggered',
      reason: 'Strong jolt, sharp speed drop, and sustained stop occurred in the same time window.',
      shouldPromptSafetyCheck: true,
      isPossibleMiss: false,
      checks,
    };
  }

  // Strong jolt but vehicle keeps moving (e.g. Pothole)
  if (joltCheck.status === 'pass' && speedDropCheck.status === 'fail') {
    return {
      outcome: 'keep_monitoring',
      headline: 'Keep monitoring',
      reason: 'Strong jolt detected, but speed remained high — treated as likely road bump (e.g., pothole).',
      shouldPromptSafetyCheck: false,
      isPossibleMiss: false,
      checks,
    };
  }

  // Weak impact / low spike despite sharp drop + sustained stop + notable rotation
  const isWeakImpactExample =
    scenarioId === 'weak_impact' ||
    (joltCheck.status === 'fail' &&
      speedDropCheck.status === 'pass' &&
      stopCheck.status === 'pass' &&
      rotationCheck.status === 'fail' &&
      input.rotation_dps !== null &&
      input.rotation_dps >= 35);

  if (isWeakImpactExample) {
    return {
      outcome: 'possible_miss',
      headline: 'Possible miss — keep SOS visible',
      reason: 'Sharp drop and sustained stop with mild rotation, but peak jolt stayed below demo threshold. Keep Manual SOS prominent.',
      shouldPromptSafetyCheck: false,
      isPossibleMiss: true,
      checks,
    };
  }

  return {
    outcome: 'no_prompt',
    headline: 'No automatic prompt',
    reason: 'Combined time-window criteria (strong jolt + sharp speed drop + sustained stop) were not all met.',
    shouldPromptSafetyCheck: false,
    isPossibleMiss: false,
    checks,
  };
}
