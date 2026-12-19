# Flight Intel — Tableau Viz Extension

*Turning Flight Data into Actionable Insights · Explore · Analyze · Fly Better*

Flight Intel is a **Tableau Viz Extension**: a custom chart type you pick from the **Marks card**. It draws a
complete flight-performance experience inside one worksheet, so you can drop it on any dashboard:

- **KPI cards**: Flights, Avg Arrival Delay, Avg Departure Delay and Time Recovered. Each card has a weekly sparkline, and you can click a card to switch every chart to that measure.
- **US Flight Network map**: the 350 busiest routes glow by volume. Dots are cities, sized by traffic and colored better or worse than average. Click a dot to filter by that origin. A "Busiest routes" list sits beside the map, and there is a full-screen mode.
- **Performance by Airline**: airlines ranked best to worst against an average reference line, with All, Best 5 and Worst 5 views.
- **Weekly Trend**: departure and arrival delay, with the gap between them shaded. That gap is the time recovered in the air. Partial weeks are marked.
- **Busiest Origin and Destination Cities**: the selected measure for the highest-traffic cities.
- **Built for data literacy**: an ⓘ on every element, a plain-language *Key insight* sentence, a **How to read** guide, tooltips that state how many flights each number is based on, and teal/orange/grey colors that always mean *better / worse / about average*.

Everything runs in the browser. **No Python is needed anywhere.** You only need Node.js (which includes npm) for local hosting or rebuilding.

---

## What's in this folder

| Path | What it is |
|---|---|
| `dist/` | **Ready-to-host build.** Upload or serve this folder as is. |
| `manifests/FlightIntel-localhost.trex` | Manifest for Tableau Desktop while you serve `dist/` on your own machine. |
| `start-local.cmd` / `start-local.sh` | Double-click (Windows) or run (Mac) to serve `dist/` at http://localhost:8765. |
| `src/` | TypeScript source (D3 v7, us-atlas map, bundled; no CDN). |
| `tests/` | Vitest unit tests for the aggregation logic and the field mapping. |
| `scripts/make-trex.mjs` | Generates a manifest for any hosting URL (Node only). |

---

## 1 · Try it locally with Tableau Desktop (about 5 minutes)

1. Install **Node.js LTS** from nodejs.org if you don't have it.
2. Double-click **`start-local.cmd`** (Windows). On a Mac, run `sh start-local.sh` in Terminal.
   Leave that window open; it serves the extension at `http://localhost:8765/index.html`.
   - Check it: open http://localhost:8765/index.html?demo in your browser. You'll see the preview with bundled sample data.
3. In Tableau Desktop, connect to the published data source **US-Flight-Data-Ojo** and open a new worksheet.
4. On the **Marks card**, open the mark-type dropdown and choose **Viz Extensions › Access Local Viz Extensions**. Then pick `manifests/FlightIntel-localhost.trex`.
5. Drag fields onto Flight Intel's four tiles:

| Tile | Drop these | Notes |
|---|---|---|
| **Airline** | `Airline Name` | `Airline Code` also works. |
| **Route** | `Origin City Name`, then `Dest City Name` | Fields are recognised by name, so the order only matters if you rename them. |
| **Week** | `Flight Date` | Right-click the pill and choose the **exact-date Week** (e.g. "Week 5, 2015"), *not* "Week Number". |
| **Measures** | `CNT(Airline Code)`, `SUM(Departure Delay)`, `SUM(Arrival Delay)` | Optional: `CNT(Arrival Delay)` (makes the arrival average exact when some values are blank) and `SUM(Taxi Out)` (unlocks the Taxi-Out measure). For the flight count you can also use the auto-generated `Flight Data (Count)` field. |

Until the required fields are in place, Flight Intel shows a **setup checklist** with each field's status and a tip.

> **Why SUM and Count instead of AVG?** Flight Intel recalculates every average from totals for whatever you filter to, so the numbers stay correct (no "average of averages"). If you do drop AVG, it converts the value back to a total automatically.

## 2 · Use it on Tableau Cloud (needs HTTPS)

Tableau Cloud only loads extensions served over **https**. Any static host works, because `dist/` is a plain folder of files:

1. Host the `dist/` folder, for example on **Vercel** (import this project; the framework is detected as *Vite*, the build command is `npm run build` and the output folder is `dist`), GitHub Pages, Netlify or your company's web server.
2. Create a manifest that points at it:
   ```
   npm install
   npm run trex -- https://YOUR-SITE.vercel.app
   ```
   This writes `manifests/FlightIntel.trex`.
3. Ask your Tableau Cloud site admin to allow that URL under **Settings › Extensions** (viz extensions).
4. In web authoring, choose **Marks › Viz Extensions › Access Local Viz Extensions** and upload `FlightIntel.trex`.

## 3 · Rebuild after changing the code (optional)

```
npm install        # once
npm run dev        # live preview at http://localhost:8765/index.html?demo
npm test           # unit tests
npm run build      # type-check and write dist/
```

---

## How the numbers work

| Measure | Formula | Better when |
|---|---|---|
| Avg Arrival Delay | Σ arrival delay ÷ flights with an arrival value | lower |
| Avg Departure Delay | Σ departure delay ÷ flights | lower |
| Time Recovered | Avg Departure Delay − Avg Arrival Delay (minutes made up in the air) | higher |
| Avg Taxi-Out Time | Σ taxi out ÷ flights | lower |
| Flights | count of flights | neutral (volume) |

- **Color rule:** teal is better than the average of what's shown, orange is worse, and grey is within ±5% (or ±0.25 min) of the average. Volume (Flights) is always blue, because more flights is neither good nor bad.
- **Mainland US only** (on by default) leaves out flights to or from AK, HI, PR, VI and Pacific territories, matching the map.
- **Partial weeks:** the first week (Jan 1–3, 2015) and the last week (Mar 8–9) hold only a few days. They are drawn hollow and dashed, and sparklines leave them out, so they don't look like real drops.
- Each chart ignores *its own* filter so you can still compare. For example, picking Delta highlights Delta among all airlines while the other charts narrow to Delta.

**Checked against Tableau:**
- All flights: 985,268 flights, 6.96 min average arrival delay and 10.65 min average departure delay. Flight Intel shows 985K, 7.0 min and 10.6 min.
- Delta flights from Atlanta: 40,811 flights, 0.93 min average arrival delay and 7.29 min average departure delay. Flight Intel shows 40.8K, 0.9 min and 7.3 min.

## Credits

- Tableau Extensions API library (MIT), bundled in `dist/lib`.
- us-atlas / topojson (ISC) and D3 (ISC).
- City coordinates come from the OurAirports public-domain data (each city's main airport).
- Preview data: weekly aggregates of US-Flight-Data-Ojo.
