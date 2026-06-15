import { describe, it, expect } from 'vitest';
import { deriveFiscalPeriod } from './fiscalPeriod.js';
import { CleaningError } from './errors.js';

// 🔴 Rule 1 — FMonth is a 24-month biennium counter starting Jul 2021.
describe('deriveFiscalPeriod', () => {
  it('maps FMonth 1 → fiscal month 1, FY2022, Jul 2021', () => {
    expect(deriveFiscalPeriod(1)).toEqual({
      fiscalMonth: 1,
      fiscalYear: 2022,
      periodDate: '2021-07-01',
    });
  });

  it('maps FMonth 6 → fiscal month 6, FY2022, Dec 2021', () => {
    expect(deriveFiscalPeriod(6)).toEqual({
      fiscalMonth: 6,
      fiscalYear: 2022,
      periodDate: '2021-12-01',
    });
  });

  it('maps FMonth 12 → fiscal month 12, FY2022, Jun 2022 (last month of FY2022)', () => {
    expect(deriveFiscalPeriod(12)).toEqual({
      fiscalMonth: 12,
      fiscalYear: 2022,
      periodDate: '2022-06-01',
    });
  });

  it('maps FMonth 13 → fiscal month 1, FY2023, Jul 2022 (first month of FY2023)', () => {
    expect(deriveFiscalPeriod(13)).toEqual({
      fiscalMonth: 1,
      fiscalYear: 2023,
      periodDate: '2022-07-01',
    });
  });

  it('maps FMonth 24 → fiscal month 12, FY2023, Jun 2023 (last month of FY2023)', () => {
    expect(deriveFiscalPeriod(24)).toEqual({
      fiscalMonth: 12,
      fiscalYear: 2023,
      periodDate: '2023-06-01',
    });
  });

  it('throws CleaningError on out-of-range or non-integer FMonth', () => {
    expect(() => deriveFiscalPeriod(0)).toThrow(CleaningError);
    expect(() => deriveFiscalPeriod(25)).toThrow(CleaningError);
    expect(() => deriveFiscalPeriod(1.5)).toThrow(CleaningError);
  });
});
