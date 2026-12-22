import {
  AVERAGE_COURIER_SPEED_KMH,
  DEFAULT_TIMEZONE_OFFSET_MINUTES,
  DEFAULT_TRAVEL_MINUTES,
  PICKUP_HANDOFF_MINUTES,
} from "@twiggy/shared";

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers between two coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export interface EtaEstimate {
  distanceKm: number | null;
  travelMinutes: number;
  prepMinutes: number;
  estimatedDeliveryMinutes: number;
  method: "haversine" | "default_travel_estimate";
}

/**
 * Computes delivery ETA = prepMinutes + travelMinutes.
 * Documented formula:
 * - When both restaurant and user coordinates are available:
 *   travelMinutes = ceil((haversineKm / 22 km/h) * 60) + 5 min pickup handoff.
 * - Otherwise uses DEFAULT_TRAVEL_MINUTES (15 min).
 */
export function estimateDeliveryEta(params: {
  prepMinutes: number;
  restaurantLat: number | null;
  restaurantLng: number | null;
  userLat?: number;
  userLng?: number;
}): EtaEstimate {
  const prepMinutes = Math.max(0, Math.round(params.prepMinutes));
  const hasCoords =
    params.restaurantLat !== null &&
    params.restaurantLng !== null &&
    typeof params.userLat === "number" &&
    typeof params.userLng === "number" &&
    Number.isFinite(params.userLat) &&
    Number.isFinite(params.userLng);

  if (!hasCoords) {
    return {
      distanceKm: null,
      travelMinutes: DEFAULT_TRAVEL_MINUTES,
      prepMinutes,
      estimatedDeliveryMinutes: prepMinutes + DEFAULT_TRAVEL_MINUTES,
      method: "default_travel_estimate",
    };
  }

  const distanceKm = haversineDistanceKm(
    params.restaurantLat!,
    params.restaurantLng!,
    params.userLat!,
    params.userLng!,
  );
  const travelMinutes =
    Math.max(5, Math.ceil((distanceKm / AVERAGE_COURIER_SPEED_KMH) * 60) + PICKUP_HANDOFF_MINUTES);

  return {
    distanceKm: Math.round(distanceKm * 100) / 100,
    travelMinutes,
    prepMinutes,
    estimatedDeliveryMinutes: prepMinutes + travelMinutes,
    method: "haversine",
  };
}

export interface OpenHoursEvaluation {
  openHours: string | null;
  isOvernight: boolean;
  withinOpenHours: boolean | null;
}

const OPEN_HOURS_REGEX = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Evaluates whether a given instant falls within an "HH:MM-HH:MM" schedule,
 * handling overnight windows such as "18:00-02:00" accurately.
 * Defaults to IST (UTC+05:30) for the official Indian city dataset.
 */
export function evaluateOpenHours(
  openHours: string | null,
  at: Date = new Date(),
  tzOffsetMinutes: number = DEFAULT_TIMEZONE_OFFSET_MINUTES,
): OpenHoursEvaluation {
  if (!openHours) {
    return { openHours: null, isOvernight: false, withinOpenHours: null };
  }
  const match = OPEN_HOURS_REGEX.exec(openHours.trim());
  if (!match) {
    return { openHours, isOvernight: false, withinOpenHours: null };
  }

  const openMin = Number(match[1]) * 60 + Number(match[2]);
  const closeMin = Number(match[3]) * 60 + Number(match[4]);
  const isOvernight = closeMin < openMin;

  const localTotalMinutes =
    (Math.floor(at.getTime() / 60_000) + tzOffsetMinutes) % 1440;
  const nowMin = localTotalMinutes < 0 ? localTotalMinutes + 1440 : localTotalMinutes;

  let withinOpenHours: boolean;
  if (closeMin === openMin) {
    withinOpenHours = true; // 24-hour window
  } else if (isOvernight) {
    withinOpenHours = nowMin >= openMin || nowMin < closeMin;
  } else {
    withinOpenHours = nowMin >= openMin && nowMin < closeMin;
  }

  return {
    openHours,
    isOvernight,
    withinOpenHours,
  };
}
