// Builds the co-host hero: lower-48 US in GLA black and gold, a dot on each major metro,
// Salt Lake City and Wilmington (GLA's current cities) marked.
// Usage: in an empty folder run `npm install us-atlas@3.0.1 topojson-client@3.1.0 d3-geo@3.1.1`, then
//   node scripts/cohost-us-map.mjs <that folder> public/cohost-us-map.svg
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const [toolsDir, out] = process.argv.slice(2);
const require = createRequire(`${toolsDir}/package.json`);
const { feature, mesh } = require("topojson-client");
const { geoAlbers, geoPath } = require("d3-geo");
const us = JSON.parse(readFileSync(`${toolsDir}/node_modules/us-atlas/states-10m.json`, "utf8"));

const W = 1800, H = 1000;
// Lower 48 only: Alaska, Hawaii and territories would need insets that look odd behind a headline.
const skip = new Set(["02", "15", "60", "66", "69", "72", "78"]);
const states = feature(us, us.objects.states);
states.features = states.features.filter((f) => !skip.has(String(f.id)));
// Just the map, on a transparent background: the page places it beside the headline (or below it on phones).
const projection = geoAlbers().fitExtent([[30, 70], [1570, 970]], states) // room on the right for the Wilmington label;
const round = (d) => d.replace(/(\d+\.\d)\d+/g, "$1");
const path = geoPath(projection);
const land = round(path({ type: "FeatureCollection", features: states.features }));
const inner = round(path(mesh(us, us.objects.states, (a, b) => a !== b && !skip.has(String(a.id)) && !skip.has(String(b.id)))));

// Major US metros (lower 48), [name, lat, lon]. GLA cities flagged.
const cities = [
  ["New York", 40.7128, -74.006], ["Los Angeles", 34.0522, -118.2437], ["Chicago", 41.8781, -87.6298], ["Houston", 29.7604, -95.3698],
  ["Phoenix", 33.4484, -112.074], ["Philadelphia", 39.9526, -75.1652], ["San Antonio", 29.4241, -98.4936, "gla"], ["San Diego", 32.7157, -117.1611],
  ["Dallas", 32.7767, -96.797], ["Austin", 30.2672, -97.7431], ["Jacksonville", 30.3322, -81.6557], ["San Jose", 37.3382, -121.8863],
  ["Fort Worth", 32.7555, -97.3308], ["Columbus", 39.9612, -82.9988], ["Charlotte", 35.2271, -80.8431], ["Indianapolis", 39.7684, -86.1581],
  ["San Francisco", 37.7749, -122.4194], ["Seattle", 47.6062, -122.3321], ["Denver", 39.7392, -104.9903], ["Nashville", 36.1627, -86.7816],
  ["Oklahoma City", 35.4676, -97.5164], ["Washington", 38.9072, -77.0369], ["El Paso", 31.7619, -106.485], ["Las Vegas", 36.1699, -115.1398],
  ["Boston", 42.3601, -71.0589], ["Portland", 45.5152, -122.6784], ["Louisville", 38.2527, -85.7585], ["Memphis", 35.1495, -90.049],
  ["Detroit", 42.3314, -83.0458], ["Baltimore", 39.2904, -76.6122], ["Milwaukee", 43.0389, -87.9065], ["Albuquerque", 35.0844, -106.6504],
  ["Tucson", 32.2226, -110.9747], ["Fresno", 36.7378, -119.7871], ["Sacramento", 38.5816, -121.4944], ["Kansas City", 39.0997, -94.5786],
  ["Atlanta", 33.749, -84.388], ["Omaha", 41.2565, -95.9345], ["Raleigh", 35.7796, -78.6382], ["Miami", 25.7617, -80.1918],
  ["Minneapolis", 44.9778, -93.265], ["Tulsa", 36.154, -95.9928], ["Tampa", 27.9506, -82.4572], ["New Orleans", 29.9511, -90.0715],
  ["Cleveland", 41.4993, -81.6944], ["Orlando", 28.5383, -81.3792], ["St. Louis", 38.627, -90.1994], ["Pittsburgh", 40.4406, -79.9959],
  ["Cincinnati", 39.1031, -84.512], ["Boise", 43.615, -116.2023], ["Richmond", 37.5407, -77.436], ["Birmingham", 33.5186, -86.8104],
  ["Buffalo", 42.8864, -78.8784], ["Spokane", 47.6588, -117.426], ["Des Moines", 41.5868, -93.625], ["Charleston", 32.7765, -79.9311],
  ["Myrtle Beach", 33.6891, -78.8867], ["Savannah", 32.0809, -81.0912], ["Reno", 39.5296, -119.8138], ["Little Rock", 34.7465, -92.2896],
  ["Hartford", 41.7658, -72.6734], ["Billings", 45.7833, -108.5007], ["Sioux Falls", 43.5446, -96.7311], ["Jackson", 32.2988, -90.1848],
  ["Scottsdale", 33.4942, -111.9261], ["Knoxville", 35.9606, -83.9207], ["Portland ME", 43.6591, -70.2568], ["Fargo", 46.8772, -96.7898],
  ["Cheyenne", 41.14, -104.8202], ["Salt Lake City", 40.7608, -111.891, "gla"], ["Wilmington", 34.2257, -77.9447, "gla"],
  ["St. George", 37.0965, -113.5684, "gla"], ["Logan", 41.737, -111.8338, "gla"],
];

const dot = ([name, lat, lon, gla]) => {
  const [x, y] = projection([lon, lat]).map((v) => Math.round(v * 10) / 10);
  if (gla) return `<g><circle cx="${x}" cy="${y}" r="62" fill="url(#halo)"/><circle cx="${x}" cy="${y}" r="22" fill="none" stroke="#E0C791" stroke-width="3" opacity=".8"/><circle cx="${x}" cy="${y}" r="11" fill="#F2DDA9"/></g>`;
  return `<circle cx="${x}" cy="${y}" r="7" fill="#D3BC8D" opacity=".9"><title>${name}</title></circle>`;
};
const label = ([name, lat, lon, gla], dx, dy, anchor) => {
  if (!gla) return "";
  const [x, y] = projection([lon, lat]);
  return `<text x="${Math.round(x + dx)}" y="${Math.round(y + dy)}" text-anchor="${anchor}" font-family="Georgia, 'Times New Roman', serif" font-size="44" letter-spacing="1" fill="#F2DDA9" stroke="#15120d" stroke-width="12" stroke-linejoin="round" paint-order="stroke">${name}</text>`;
};
// Where each GLA city's name goes relative to its dot: [dx, dy, anchor]. Logan sits just north of Salt Lake City.
const LABELS = {
  "Logan": [0, -40, "middle"],
  "Salt Lake City": [-34, 15, "end"],
  "St. George": [-34, 15, "end"],
  "San Antonio": [0, 66, "middle"],
  "Wilmington": [36, 15, "start"],
};
const gla = (name) => cities.find((c) => c[0] === name);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Map of the United States with Golden Luxury Auto's cities">
<defs>
  <linearGradient id="land" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b2519"/><stop offset="1" stop-color="#1c1912"/></linearGradient>
  <radialGradient id="halo"><stop offset="0" stop-color="#E0C791" stop-opacity=".55"/><stop offset="1" stop-color="#E0C791" stop-opacity="0"/></radialGradient>
</defs>
<path d="${land}" fill="url(#land)" stroke="#B19052" stroke-width="3" stroke-linejoin="round" opacity=".95"/>
<path d="${inner}" fill="none" stroke="#B19052" stroke-width="1.5" stroke-linejoin="round" opacity=".4"/>
${cities.filter((c) => !c[3]).map(dot).join("\n")}
${cities.filter((c) => c[3]).map(dot).join("\n")}
${Object.entries(LABELS).map(([name, [dx, dy, anchor]]) => label(gla(name), dx, dy, anchor)).join("\n")}
</svg>
`;
writeFileSync(out, svg);
console.log(`wrote ${out}: ${(svg.length / 1024).toFixed(0)} KB, ${cities.length} cities`);
