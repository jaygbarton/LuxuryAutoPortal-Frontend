import { describe, expect, it } from 'vitest';
import { emptyServiceDetails, linkOilMileage, oilDetailsFromReceipt } from './ServiceRecordDetailsFields';

describe('oil-change mileage on the service form', () => {
  it('fills in 5,000 miles and the next-service mileage from the odometer on the receipt', () => {
    expect(oilDetailsFromReceipt({ serviceOdometer: 48210, nextServiceDate: null })).toEqual({ odometer: '48210', milesUntilNext: '5000', nextOdometer: '53210', nextDueDate: '' });
  });
  it('uses the 5,000-mile rule over a different reminder printed by the shop, and keeps a printed date', () => {
    expect(oilDetailsFromReceipt({ serviceOdometer: 50000, nextServiceOdometer: 53000, milesUntilNextService: 3000, nextServiceDate: '2027-01-18' }))
      .toEqual({ odometer: '50000', milesUntilNext: '5000', nextOdometer: '55000', nextDueDate: '2027-01-18' });
  });
  it('keeps a printed reminder when the receipt shows no odometer, and assumes nothing otherwise', () => {
    expect(oilDetailsFromReceipt({ serviceOdometer: null, nextServiceOdometer: 55000, milesUntilNextService: null })).toEqual({ ...emptyServiceDetails, nextOdometer: '55000' });
    expect(oilDetailsFromReceipt({})).toEqual(emptyServiceDetails);
  });
  it('fills in the rest as staff type the odometer, and clears it again with the odometer', () => {
    const typed = linkOilMileage(emptyServiceDetails, 'odometer', '61234');
    expect(typed).toEqual({ odometer: '61234', milesUntilNext: '5000', nextOdometer: '66234', nextDueDate: '' });
    expect(linkOilMileage(typed, 'odometer', '')).toEqual(emptyServiceDetails);
  });
  it('follows a different interval or next-service mileage that staff type', () => {
    const typed = linkOilMileage(emptyServiceDetails, 'odometer', '61234');
    expect(linkOilMileage(typed, 'milesUntilNext', '7500')).toMatchObject({ milesUntilNext: '7500', nextOdometer: '68734' });
    expect(linkOilMileage(typed, 'milesUntilNext', '')).toMatchObject({ milesUntilNext: '', nextOdometer: '' });
    expect(linkOilMileage(typed, 'nextOdometer', '64234')).toMatchObject({ milesUntilNext: '3000', nextOdometer: '64234' });
    // Part-way through typing, a shorter number is not yet a mileage past the odometer.
    expect(linkOilMileage(typed, 'nextOdometer', '642')).toMatchObject({ milesUntilNext: '5000', nextOdometer: '642' });
    expect(linkOilMileage(linkOilMileage(typed, 'milesUntilNext', '7500'), 'odometer', '61300')).toMatchObject({ milesUntilNext: '7500', nextOdometer: '68800' });
  });
  it('leaves the mileage fields alone without an odometer', () => {
    expect(linkOilMileage(emptyServiceDetails, 'nextOdometer', '70000')).toEqual({ ...emptyServiceDetails, nextOdometer: '70000' });
    expect(linkOilMileage(emptyServiceDetails, 'nextDueDate', '2027-01-18')).toEqual({ ...emptyServiceDetails, nextDueDate: '2027-01-18' });
  });
});
