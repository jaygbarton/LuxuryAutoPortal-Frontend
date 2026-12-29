import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
export type ServiceDetailsDraft = { odometer: string; milesUntilNext: string; nextOdometer: string; nextDueDate: string };
export const emptyServiceDetails: ServiceDetailsDraft = { odometer: '', milesUntilNext: '', nextOdometer: '', nextDueDate: '' };
/** Company rule: the next oil change is due this many miles after the last one. */
export const OIL_CHANGE_INTERVAL_MILES = 5000;
const miles = (text: string) => (/^\d{1,7}$/.test(text.trim()) ? Number(text) : null);
/**
 * Keeps the three oil-change mileage fields in step. An odometer fills in the
 * 5,000-mile interval and the next-service mileage; changing the interval moves
 * the next-service mileage, and typing a next-service mileage sets the interval.
 * Without an odometer nothing is assumed, so the form can still be sent blank.
 */
export function linkOilMileage(previous: ServiceDetailsDraft, key: keyof ServiceDetailsDraft, value: string): ServiceDetailsDraft {
  const next = { ...previous, [key]: value };
  const odometer = miles(next.odometer);
  if (key === 'odometer') {
    if (odometer === null) return { ...next, nextOdometer: '', milesUntilNext: next.milesUntilNext === String(OIL_CHANGE_INTERVAL_MILES) ? '' : next.milesUntilNext };
    const interval = miles(next.milesUntilNext) || OIL_CHANGE_INTERVAL_MILES;
    return { ...next, milesUntilNext: String(interval), nextOdometer: String(odometer + interval) };
  }
  if (key === 'milesUntilNext' && odometer !== null) {
    const interval = miles(value);
    return { ...next, nextOdometer: interval ? String(odometer + interval) : '' };
  }
  if (key === 'nextOdometer' && odometer !== null) {
    const target = miles(value);
    return target !== null && target > odometer ? { ...next, milesUntilNext: String(target - odometer) } : next;
  }
  return next;
}
/** What the receipt reader found, with the 5,000-mile rule applied to the odometer it read. */
export function oilDetailsFromReceipt(reading: { serviceOdometer?: number | null; nextServiceOdometer?: number | null; milesUntilNextService?: number | null; nextServiceDate?: string | null }): ServiceDetailsDraft {
  const nextDueDate = reading.nextServiceDate || '';
  if (reading.serviceOdometer != null) return linkOilMileage({ ...emptyServiceDetails, nextDueDate }, 'odometer', String(reading.serviceOdometer));
  // No odometer on the receipt: keep any reminder the shop printed until staff type the odometer.
  return { odometer: '', milesUntilNext: reading.milesUntilNextService != null ? String(reading.milesUntilNextService) : '', nextOdometer: reading.nextServiceOdometer != null ? String(reading.nextServiceOdometer) : '', nextDueDate };
}
export function ServiceRecordDetailsFields({ value, onChange, oil }: { value: ServiceDetailsDraft; onChange: (value: ServiceDetailsDraft) => void; oil: boolean }) {
  return <fieldset className="rounded-lg border border-primary/25 bg-primary/5 p-3 sm:p-4">
    <legend className="px-1 text-sm font-semibold">Service record details</legend>
    <p className="mb-3 text-xs text-muted-foreground">This form and its receipts appear in vehicle service history and the service calendar. Approval updates last-serviced and due dates. These details do not schedule an appointment.</p>
    <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">{([
      ['odometer', 'Odometer at service (miles)', 'number', '0', '2000000'],
      ['milesUntilNext', 'Miles until next service', 'number', '1', '100000'],
      ['nextOdometer', 'Next service at (odometer miles)', 'number', '0', '2000000'],
      ['nextDueDate', 'Next service due date', 'date', undefined, undefined],
    ] as const).map(([key,label,type,min,max]) => <div key={key} className="min-w-0 space-y-1"><Label htmlFor={`service-form-${key}`}>{label}</Label><Input id={`service-form-${key}`} type={type} min={min} max={max} step={type === 'number' ? 1 : undefined} inputMode={type === 'number' ? 'numeric' : undefined} className="h-11 w-full min-w-0" placeholder={oil && key === 'milesUntilNext' ? String(OIL_CHANGE_INTERVAL_MILES) : undefined} value={value[key]} onChange={e => onChange(oil ? linkOilMileage(value, key, e.target.value) : { ...value, [key]: e.target.value })} /></div>)}</div>
    <p className="mt-3 text-xs text-muted-foreground">{oil ? `The next oil change is set ${OIL_CHANGE_INTERVAL_MILES.toLocaleString()} miles after the odometer at service. If the odometer was not read from the receipt, type it in and the rest fills in. ` : ''}Enter missing conditions manually. Leave unknown values blank.</p>
  </fieldset>;
}
