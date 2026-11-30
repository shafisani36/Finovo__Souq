/**
 * Product-level settings in one place.
 * Values marked "proposed" are waiting for team lead approval (see Technical Plan section 16.1).
 */
export const APP_NAME = 'Finovo Souq';
export const CURRENCY = 'SAR';

export const SAUDI_CITIES = ['Riyadh', 'Jeddah', 'Mecca', 'Medina', 'Dammam', 'Khobar', 'Taif', 'Abha', 'Tabuk', 'Buraidah'] as const;

/** Photo file rules (the server allows up to 8 MB); how many photos an ad may have is set by admins in Settings */
export const LISTING_PHOTO_LIMITS = {
  maxSizeBytes: 8 * 1024 * 1024,
  acceptedTypes: ['image/jpeg', 'image/png', 'image/webp'],
} as const;

/** Proposed pagination default */
export const DEFAULT_PAGE_SIZE = 12;

/** City centres for the map and "near me"; keep in step with SAUDI_CITIES */
export const CITY_CENTRES: Record<(typeof SAUDI_CITIES)[number], [number, number]> = {
  Riyadh: [24.7136, 46.6753],
  Jeddah: [21.4858, 39.1925],
  Mecca: [21.3891, 39.8579],
  Medina: [24.5247, 39.5692],
  Dammam: [26.4207, 50.0888],
  Khobar: [26.2172, 50.1971],
  Taif: [21.2703, 40.4158],
  Abha: [18.2465, 42.5117],
  Tabuk: [28.3835, 36.5662],
  Buraidah: [26.326, 43.975],
};
