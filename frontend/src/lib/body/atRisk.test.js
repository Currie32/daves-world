import { describe, it, expect } from 'vitest';
import { AT_RISK, AT_RISK_KEYS } from './atRisk';

describe('organs at risk of untreated hypertension (OpenStax §20.4)', () => {
  it('lists the four organs with their outcomes', () => {
    expect(AT_RISK_KEYS).toEqual(['heart', 'brain', 'kidneys', 'arteries']);
    const all = AT_RISK.flatMap(o => o.outcomes).sort();
    expect(all).toEqual(['aneurysm', 'chronic kidney disease', 'heart attack', 'heart failure', 'peripheral arterial disease', 'stroke']);
  });
});
