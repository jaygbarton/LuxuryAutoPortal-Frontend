import cities from "./us-cities.json";
import { cityGroups, cityLabel, type CityRoute } from "./citySearch";

export function citySuggestions(routes: CityRoute[], direction: "from" | "to", linkedCity: string, typed: string) {
  const query = typed.trim().toLowerCase();
  if (query.length < 2) return [];
  const live = cityGroups(routes, direction, linkedCity).flatMap(group => group.cities);
  const options = new Map(cities.map(city => {
    const label = cityLabel(city.city, city.state);
    return [label.toLowerCase(), { label, count: 0, population: city.population }];
  }));
  for (const city of live) {
    const key = city.label.toLowerCase();
    options.set(key, { label: city.label, count: city.count, population: options.get(key)?.population ?? 0 });
  }
  return [...options.values()].filter(city => city.label.toLowerCase().includes(query))
    .sort((a, b) => Number(b.count > 0) - Number(a.count > 0) || b.population - a.population || a.label.localeCompare(b.label))
    .slice(0, 8);
}
