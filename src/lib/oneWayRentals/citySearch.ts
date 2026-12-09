export type CityRoute = {
  originCity: string;
  originState: string;
  destCity: string;
  destState: string;
  status: string;
};

export const cityLabel = (city: string, state: string) => `${city.trim()}, ${state.trim()}`;
const normalize = (value: string) => value.trim().toLocaleLowerCase();

export function matchesCity(route: CityRoute, direction: "from" | "to", value: string) {
  if (!value.trim()) return true;
  const label = direction === "from"
    ? cityLabel(route.originCity, route.originState)
    : cityLabel(route.destCity, route.destState);
  if (value.includes(",")) return normalize(label) === normalize(value);
  return normalize(direction === "from" ? route.originCity : route.destCity) === normalize(value);
}

export function cityGroups(routes: CityRoute[], direction: "from" | "to", linkedCity = "", typed = "") {
  const options = new Map<string, { label: string; state: string; count: number }>();
  for (const route of routes) {
    if (route.status !== "open" || !matchesCity(route, direction === "from" ? "to" : "from", linkedCity)) continue;
    const city = direction === "from" ? route.originCity : route.destCity;
    const state = (direction === "from" ? route.originState : route.destState).trim().toUpperCase();
    const label = cityLabel(city, state);
    const key = normalize(label);
    const existing = options.get(key);
    if (existing) existing.count += 1;
    else options.set(key, { label, state, count: 1 });
  }
  const groups = new Map<string, { label: string; state: string; count: number }[]>();
  for (const option of options.values()) {
    if (!normalize(option.label).includes(normalize(typed))) continue;
    groups.set(option.state, [...(groups.get(option.state) ?? []), option]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([state, cities]) => ({
    state,
    cities: cities.sort((a, b) => a.label.localeCompare(b.label)),
  }));
}

export const swapCities = (from: string, to: string) => ({ from: to, to: from });

export const alertCities = (direction: "from" | "to", typed: string, linkedCity: string) => ({
  alertFrom: direction === "from" ? typed.trim() : linkedCity,
  alertTo: direction === "to" ? typed.trim() : linkedCity,
});
