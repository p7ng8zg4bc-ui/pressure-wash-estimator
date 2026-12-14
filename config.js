/*
 * Estimator configuration.
 *
 * Everything business-specific lives here: brand, map start point, surface
 * types, services and prices. To adapt the tool for another company or trade,
 * copy a preset under `trades`, change the numbers and set `activeTrade`.
 * No changes to app.js are needed.
 *
 * Measurement bases a service can price on:
 *   area  - the flat area of the drawn shape (driveway, patio, deck)
 *   wall  - exterior wall area: perimeter x wallHeightFt x stories (siding)
 *   roof  - footprint area x roof pitch factor (roof)
 */
window.ESTIMATOR_CONFIG = {
  brand: {
    name: "Brightside Exterior Wash",
    shortName: "Brightside",
    tagline: "Soft washing & pressure washing for homes and storefronts",
    phone: "(555) 010-0142",
    email: "quotes@brightside-wash.example",
    serviceArea: "Demo company: not a real business",
    primary: "#0b6bcb",
    accent: "#16a34a",
    quotePrefix: "BEW",
    quoteValidDays: 30
  },

  map: {
    // Demo start point (a public, non-residential property).
    center: [28.538336, -81.379234],
    zoom: 19,
    searchCountry: "us"
  },

  activeTrade: "pressure-washing",

  trades: {
    "pressure-washing": {
      label: "Pressure washing & soft washing",
      minimumJob: 150,
      bundle: { minServices: 3, percent: 10 },
      wallHeightFt: 9,
      surfaces: [
        {
          id: "concrete",
          label: "Driveway / patio / walkway",
          defaultName: "Driveway",
          color: "#f59e0b",
          services: [
            { id: "wash", label: "Surface clean (concrete)", basis: "area", rate: 0.25, default: true },
            { id: "stain", label: "Oil & rust stain treatment", basis: "area", rate: 0.15 }
          ]
        },
        {
          id: "house",
          label: "House or building (trace the roof outline)",
          defaultName: "House",
          color: "#3b82f6",
          options: [
            {
              id: "stories", label: "Stories", default: "1",
              choices: [
                { value: "1", label: "1 story", stories: 1, sidingRateMultiplier: 1 },
                { value: "2", label: "2 stories", stories: 2, sidingRateMultiplier: 1.5 }
              ]
            },
            {
              id: "pitch", label: "Roof pitch", default: "standard",
              choices: [
                { value: "standard", label: "Standard", roofFactor: 1.15, roofRateAdd: 0 },
                { value: "steep", label: "Steep (8/12+)", roofFactor: 1.4, roofRateAdd: 0.10 }
              ]
            }
          ],
          services: [
            { id: "siding", label: "Siding soft wash", basis: "wall", rate: 0.20, default: true },
            { id: "roof", label: "Roof soft wash", basis: "roof", rate: 0.40 }
          ]
        },
        {
          id: "deck",
          label: "Deck",
          defaultName: "Deck",
          color: "#a855f7",
          services: [
            { id: "wash", label: "Deck wash", basis: "area", rate: 0.35, default: true },
            { id: "seal", label: "Stain & seal", basis: "area", rate: 1.00 }
          ]
        }
      ],
      quoteNotes: [
        "Prices are based on measurements from satellite imagery and are confirmed on site before work starts.",
        "Customer provides access to an outdoor water spigot.",
        "Plants near treated areas are pre-wet and rinsed after soft washing."
      ]
    }
  }
};
