# Map-based pressure washing estimator (demo)

A customer or contractor finds a property on a satellite map, traces the surfaces to clean
(driveway, patio, house, deck), picks services and gets an itemized, branded quote they can
print or save as a PDF.

**Live demo:** https://p7ng8zg4bc-ui.github.io/pressure-wash-estimator/
**Sample job pre-loaded:** https://p7ng8zg4bc-ui.github.io/pressure-wash-estimator/?demo

![Estimator with a traced sample property](docs/screenshot-estimate.png)

![Itemized quote](docs/screenshot-quote.png)

"Brightside Exterior Wash" is a fictional business. Prices are sample values. The sample job is traced on a
city-owned historic house museum, not a private home.

## What it does
- Address search (OpenStreetMap Nominatim) and Esri satellite imagery. No API keys.
- Trace surfaces as polygons. Area is measured automatically and can be overridden by hand.
- House outlines price two ways: siding by wall area (perimeter × wall height × stories)
  and roof by footprint × pitch factor.
- Per-square-foot rates, add-on services, story and pitch adjustments, a minimum job charge
  and a bundle discount.
- Printable, branded quote with quote number and expiry date.
- Measurements are kept in the browser between visits.

## Adapting it to another business or trade
All brand details, surfaces, services and prices live in [`config.js`](config.js).
Change the numbers, or add a new trade preset, without touching the app code.

## Tech
Plain HTML, CSS and JavaScript. Leaflet and Leaflet-Geoman (MIT) are vendored in `vendor/`.
Hosted free on GitHub Pages.
