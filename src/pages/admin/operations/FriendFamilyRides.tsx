export type FriendFamilyRide = { taskId: number; date: string; taskType: string; carName: string | null; completed: boolean };
export type FriendFamilyPerson = { employeeId: number | null; name: string; rides: number; amount: number; items: FriendFamilyRide[] };
export type FriendFamilyData = { payPerRide: number; people: FriendFamilyPerson[] };

const dollars = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const TASK_LABELS: Record<string, string> = { pickup: 'Pick up', delivery: 'Drop off', airport: 'Airport run', custom: 'Custom task' };
/** "2026-12-11" as "Dec 11": the day is already the company's calendar day, so it is not shifted again. */
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
 * Rides a friend or family member gave an employee so the employee could drive a car to or from the airport.
 * Each is chosen as the driver on the Day Schedule and paid a flat amount; this lists how many each employee had
 * in the selected month.
 */
export function FriendFamilyRides({ data, monthLabel }: { data: FriendFamilyData | undefined; monthLabel: string }) {
  if (!data) return null;
  const totalRides = data.people.reduce((sum, person) => sum + person.rides, 0);
  return <section aria-label="Friend and family rides" className="rounded-lg border bg-white p-4 text-sm">
    <header className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="text-base font-semibold">Friend/Family rides</h3>
      <p className="font-medium">{totalRides} {totalRides === 1 ? 'ride' : 'rides'} · {dollars(totalRides * data.payPerRide)}</p>
    </header>
    <p className="mt-1 text-xs text-muted-foreground">
      When a friend or family member drives an employee so they can take a car to or from the airport, they are paid {dollars(data.payPerRide)} a ride.
      Counted from tasks in {monthLabel} where the driver on the Day Schedule is set to Friend/Family.
    </p>
    {data.people.length === 0
      ? <p className="mt-3 text-muted-foreground">No Friend/Family rides in {monthLabel}.</p>
      : <ul className="mt-3 divide-y">
        {data.people.map(person => {
          const open = person.items.filter(item => !item.completed).length;
          return <li key={person.employeeId ?? 'unassigned'} className="py-2">
            <details>
              <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{person.name}</span>
                <span>{person.rides} {person.rides === 1 ? 'ride' : 'rides'} · {dollars(person.amount)}{open > 0 && <span className="text-muted-foreground"> ({open} not completed yet)</span>}</span>
              </summary>
              <ul className="mt-1 space-y-1 pl-4 text-xs text-muted-foreground">
                {person.items.map(item => <li key={item.taskId}>
                  {dayLabel(item.date)} · {TASK_LABELS[item.taskType] ?? item.taskType}{item.carName ? ` · ${item.carName}` : ''}{item.completed ? '' : ' · not completed yet'}
                </li>)}
              </ul>
            </details>
          </li>;
        })}
      </ul>}
  </section>;
}
