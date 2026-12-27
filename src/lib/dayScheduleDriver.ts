type DriverTask = { type: string; location?: string | null; requires_driver?: boolean; airport_parking_required?: boolean; driver_assignment_type?: string | null; driver_assigned_to_id?: number | null };

/** Driver choices that name no employee: an Uber, a friend or family member, or no driver needed. */
export const UNNAMED_TASK_DRIVERS = ['uber', 'friend_family', 'na'] as const;
export type UnnamedTaskDriver = typeof UNNAMED_TASK_DRIVERS[number];
export function isUnnamedTaskDriver(value: unknown): value is UnnamedTaskDriver {
  return (UNNAMED_TASK_DRIVERS as readonly unknown[]).includes(value);
}

export function needsTaskDriver(event: DriverTask): boolean {
  if (/\b50\s*(?:s|south)\.?\s+redwood\b/i.test(event.location || '')) return false;
  if (event.requires_driver !== undefined) return event.requires_driver;
  return event.type === 'custom' || event.type === 'airport' || event.airport_parking_required === true
    || ['pickup', 'delivery'].includes(event.type) && /\bair\s*port\b|\bterminal\b|^(SLC|ILM|LAS|MCO|TPA|DEN|PHX|LAX|SFO)$/i.test((event.location || '').trim());
}

export function hasTaskDriver(event: DriverTask): boolean {
  if (isUnnamedTaskDriver(event.driver_assignment_type)) return true;
  return event.driver_assignment_type === 'employee' && Number.isSafeInteger(event.driver_assigned_to_id) && Number(event.driver_assigned_to_id) > 0;
}
