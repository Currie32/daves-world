import { describe, it, expect } from 'vitest';
import { arterioleWalls, ML_HEALTHY, ML_REMODELLED, ML_UPPER_NORMAL } from './arteriole';

describe('small-artery wall geometry', () => {
  it('healthy lumen is 30 µm across', () => {
    expect(arterioleWalls({ ratio: 1, remodelled: false }).healthy.lumenR).toBe(15);
  });

  it('the narrowed lumen follows the radius ratio', () => {
    expect(arterioleWalls({ ratio: 0.8, remodelled: false }).now.lumenR).toBeCloseTo(12, 9);
  });

  it('contracted cells are thicker by 1/√(length ratio)', () => {
    const { healthy, now } = arterioleWalls({ ratio: 0.8, remodelled: false });
    expect(now.wall / healthy.wall).toBeCloseTo(1 / Math.sqrt(0.8), 9);
  });

  it('with no narrowing and no remodelling both walls match', () => {
    const { healthy, now } = arterioleWalls({ ratio: 1, remodelled: false });
    expect(now.wall).toBeCloseTo(healthy.wall, 9);
  });

  it('remodelled: media-to-lumen ratio above the 0.11 normal limit, healthy below it', () => {
    const { healthy, now } = arterioleWalls({ ratio: 0.8, remodelled: true });
    expect(healthy.ml).toBe(ML_HEALTHY);
    expect(now.ml).toBe(ML_REMODELLED);
    expect(healthy.ml).toBeLessThan(ML_UPPER_NORMAL);
    expect(now.ml).toBeGreaterThan(ML_UPPER_NORMAL);
    expect(now.wall).toBeGreaterThan(healthy.wall);
  });
});
