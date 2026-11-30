import { describe, expect, it } from 'vitest';
import { distanceKm, nearestCity } from './geo';

describe('geo helpers', () => {
  it('measures distance between two cities', () => {
    // Riyadh to Jeddah is about 850 km in a straight line
    const km = distanceKm([24.7136, 46.6753], [21.4858, 39.1925]);
    expect(km).toBeGreaterThan(820);
    expect(km).toBeLessThan(880);
  });

  it('finds the closest listed city', () => {
    expect(nearestCity([24.8, 46.7]).city).toBe('Riyadh');
    expect(nearestCity([26.28, 50.2]).city).toBe('Khobar');
    expect(nearestCity([21.5, 39.2]).city).toBe('Jeddah');
  });
});
