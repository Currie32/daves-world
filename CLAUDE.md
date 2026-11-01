# Dave's World

Personal website built with React 19 + Vite, hosted on Firebase (Firestore + Hosting + Cloud Functions).

## Project Structure

```
frontend/
  src/
    pages/           # Page components (one per route)
    components/      # Shared UI: Layout, PageHeader, SearchInput, TagPill, StarRating, AdminGate, EmptyState
    hooks/           # useAuth.js (returns {user, loading, isAdmin})
    lib/             # firebase.js, fuzzySearch.js (Fuse.js wrapper)
    data/            # projects.json, cookbooks-index.json
    index.css        # CSS custom properties (theme)
    App.jsx          # Router setup (BrowserRouter + Layout wrapper)
functions/           # Python Cloud Functions (recipe scraper)
firestore.rules      # Firestore security rules
science/             # Rust physiology engine (Cargo workspace; see science/README.md)
```

## Pages

| Route | File | Description |
|---|---|---|
| `/` | Home.jsx | Landing page with project cards |
| `/recipes` | Cookbooks.jsx | Recipe/cookbook browser, recipe search, web recipe import |
| `/recommendations` | Recommendations.jsx | Curated recommendations with map + admin CRUD |
| `/weather` | Weather.jsx | Ensemble forecast with uncertainty viz, plus History tab (`components/WeatherHistory.jsx`: past month/year temp and precipitation vs 1991-2020 normals); `/weather-forecast` redirects here |
| `/movie-finder` | MovieFinder.jsx | Movie discovery by mood/taste with streaming availability |
| `/running` | Running.jsx | Public run log from a Strava export: year totals, 12-month heatmap framed on Port Moody (`heatmap/{year}` docs from `scripts/running/build_heatmap.py`), recent runs, run detail with a topo map linked to one elevation + heart-rate chart (hover either to move a cursor on the other; heart rate shows only for the signed-in admin, from the admin-only `run_health` collection, one value per route point via `scripts/running/add_heart_rate.py`), splits, climb/flat/descent breakdown. Data imported by `scripts/running/` (first and last 1 km of every route are trimmed before upload; stats use the full track) |
| `/trail-poster` | TrailPoster.jsx | Trail poster maker with MapLibre GL, contour lines, export |
| `/book-finder` | BookFinder.jsx | Book recommendations from seed books via Google Books API |
| `/sp500-pe` | SP500PE.jsx | Historical S&P 500 P/E, CAPE, and earnings growth charts |
| `/events` | Events.jsx | Metro Vancouver events browser: search, map, calendar |
| `/mortgage-calculator` | MortgageCalculator.jsx | Customizable mortgage payoff calculator with charts |
| `/city-walk-planner` | CityWalkPlanner.jsx | Optimized walking route planner with Google Maps export |
| `/price-tracker` | PriceTracker.jsx | Tracks product/category prices across retailers, emails on price drops |
| `/better-spotify` | BetterSpotify.jsx | Spotify podcasts: continue listening, latest episodes (14 days), followed shows by latest release, embedding-based recommendations; Music tab: song recs grouped by genre from last-3-months listening (kids' music excluded) and the Playlist sub-tab (20 auto-picked new songs: unheard songs by your most-listened artists plus a few new artists, `buildPlaylist` in `lib/musicRecs.js`; `/playlist-generator` redirects there); hearts save/remove songs in your Spotify Liked Songs; episode rows show a one-line description preview with Show more; in-page player with play queue (`lib/useSpotifyWebPlayer.js`); podcast episodes play from the show's public RSS feed when found (`lib/podcastFeed.js`), with playback speed and lock-screen controls, else through Spotify |
| `/city-walk-planner` | CityWalkPlanner.jsx | Optimized walking/transit route builder with Google Maps export |
| `/sites-and-bites` | SitesAndBites.jsx | Curated must-see guide per destination (eat/drink/cafes/museums/attractions/outdoors) with area overview and area-coloured Leaflet map; admin generates via Claude (areas, then parallel per-category calls, verified with Places and streamed live into Firestore), everyone can view; Must-see needs Claude's pick plus high Google rating, Kid-friendly filter |
| `/science`, `/science/:conceptId` | Science.jsx | Learn biology/medicine, starting from dementia. Default view: 3D explorer (`components/science/explorer/`) that dives body → brain → hippocampus → CA1 tissue → neuron → synapse/axon → protein / chromosome → DNA (`data/science/levels.js`, scenes in `explorer/scenes/`, `?level=` in URL); Braak/Thal overlays on a real brain. Second tab: concept map. Topic pages (`data/science/concepts.js`) have interactive visuals (`components/science/visuals/`) and numbered citations (`data/science/sources.js`, DOIs verified via Crossref) |
| `/body-model` | BodyModel.jsx | Human Body Model (first version, for education): guided tours per condition, each placed on a **scale ladder** (body → organ system → organ → tissue → cell → inside the cell → molecule → gene; `lib/body/ladder.js`, `ScaleLadder.jsx`, per-condition `links` explaining how each level leads to the next). Hypertension is the flagship at every level: two forms (narrowed arterioles vs stiff aorta via the `aortic_stiffness` engine control and a tour `variant`), pressure-path figure, smooth-muscle cells (`SmoothMuscleScene.jsx`), remodelled arteriole wall (Rizzoni 2003), drug-bound receptor/enzyme/channel structures (`MoleculeScene.jsx`, PDB 4ZUD/1O86/8WE8), pathway genes (`GeneScene.jsx`, `src/data/body/genes.json` from `scripts/genes.mjs`), organs at risk. Condition chips (healthy heartbeat + 7 conditions) → `TourPanel` steps from `lib/body/conditions.js` (each step sets the 3D view, moves the body to healthy or the condition via `useSimulation().rampTo`, and shows ≤2 healthy→now readouts). Views in `components/body/Body3D.jsx`: BodyParts3D anatomy (body/chest; vessels coloured by model pressure), UK Biobank atlas heart cut open (`HeartCutaway.jsx`: valve leaflets open with flow, narrowed opening by Gorlin `valveAreaRatio`; side-by-side healthy heart; valve close-ups), inside a small artery (`VesselScene.jsx`: Evans–Fung red cells `lib/body/rbc.js`, Poiseuille narrowing), thin filament proteins (PDB 6KN7/6KN8), short-axis heart cut (`HeartCutaway` `plane='short'`), healthy outline on the current heart (`ghost`), heart wall tissue (`TissueScene.jsx`, `lib/body/tissue.js`: remodelled cell sizes and fibrosis from patient studies, labelled measured/illustrative; wall fibre stress from the model), and sarcomeres (`SarcomereScene.jsx`; length from LV volume by the Arts 1991 one-fibre model, `lib/body/sarcomere.js`). Steps can carry a clinician's figure (`ClinicalFigure.jsx`, `lib/body/figures.js`: aortic waveform, aortic/mitral cath tracings with shaded gradient, right-heart pressures, PV loop, Frank–Starling curves from `src/data/body/starling.json`, generated by `node scripts/starling.mjs`, checked by `starling.test.js`). Severity steps tested against the real engine (`conditions.test.js`). Numbers, trends, clinical criteria, PV loop, every control and the schematic sit in a collapsed "Numbers, charts and free exploration" section. Rust engine in `science/` → `public/engine/engine.wasm` via `lib/body/engine.js`; "About the model" dialog (`lib/body/validation.js`, keep in sync with `science/README.md`) |

## Design System

- **Colors**: `--color-bg: #faf8f5`, `--color-accent: #c0622f`, `--color-surface: #ffffff`, `--color-border: #e8e2da`, `--color-text: #1a1a1a`, `--color-text-muted: #6b6b6b`
- **Fonts**: Playfair Display (headings), DM Sans (body)
- **Card pattern**: white background, 1px border, 4px accent left border, 10-12px border-radius, hover lift + shadow
- **Styling**: Inline styles with CSS custom properties. Tailwind is installed but not heavily used.

## Environment Variables (`frontend/.env.local`)

- `VITE_FIREBASE_*` — Firebase config
- `VITE_SPOTIFY_CLIENT_ID` — default Spotify app in `lib/spotify.js` (was used by the Playlist Generator page; no page uses it now)
- `VITE_SPOTIFY_BETTER_CLIENT_ID` — separate Spotify app ("music-box") for Better Spotify; its redirect URIs are registered there
- `VITE_GOOGLE_MAPS_API_KEY` — Google Places autocomplete
- `VITE_ADMIN_UID` — Firebase UID for admin-only features
- `VITE_TMDB_API_KEY` — TMDB API key for movie discovery
- `VITE_MAPTILER_API_KEY` — MapTiler API key for contour tiles (Trail Poster)
- `VITE_GOOGLE_BOOKS_API_KEY` — Google Books API key for Book Finder

## Environment Variables (`functions/.env`, server-side only)

- `GOOGLE_MAPS_API_KEY` — used by the Places/Geocoding/Routes proxies
- `SCRAPERAPI_KEY` — routes price-tracker fetches through ScraperAPI for retailers that block direct requests (MEC, Canadian Tire, Amazon.ca, SportChek, Atmosphere, Walmart.ca)
- `RESEND_API_KEY`, `PRICE_ALERT_FROM`, `PRICE_ALERT_TO` — price-drop email delivery via Resend
- `ANTHROPIC_API_KEY` — Claude API for Sites and Bites guide generation (`generate_destination`); optional `SITES_BITES_MODEL` overrides the model
- `TAVILY_API_KEY` — web search for the Price Tracker's "Find retailer pages" button
- `PODCAST_PROXY_SECRET` — signs `podcast_audio_proxy` links (Better Spotify feed player); any random string

## External Services

- **Firebase**: Firestore (recommendations, website_recipes), Hosting, Cloud Functions
- **Spotify**: PKCE OAuth (shared in `lib/spotify.js`; tokens stored per client ID; each page's URL must be a registered redirect URI on its Spotify app), Web API (search, artists, `/me/shows`, `/shows/{id}/episodes`, player), Web Playback SDK (requires Premium; not on iOS), iFrame embed API (Better Spotify fallback player)
- **Google Places API**: Address autocomplete in Recommendations
- **Open-Meteo**: Ensemble forecast API plus the archive API (history and 1991-2020 normals; no auth needed)
- **Leaflet/OpenStreetMap**: Map display in Recommendations
- **TMDB**: Movie database API (discover, recommendations, watch providers)
- **MapLibre GL + OpenFreeMap**: Vector tile map rendering for Trail Poster (no API key needed)
- **MapTiler**: Contour tile source for elevation lines in Trail Poster (free tier, requires API key)
- **Google Books API**: Search and volume lookups for Book Finder
- **iTunes Search API**: No-key, CORS-enabled artist genre fallback for Better Spotify song recs when Spotify returns no artist genres (~20 req/min; cached in localStorage); also used server-side to find podcast RSS feeds
- **Podcast RSS feeds**: Better Spotify's feed player. Cloud Function `podcast_episode_audio` finds the show's feed (iTunes) and matches the episode (title, or date + length) to its audio URL; `podcast_audio_proxy` streams audio that is only served over http (e.g. the BBC) via signed links (`PODCAST_PROXY_SECRET` in `functions/.env`)
- **Hugging Face (transformers.js)**: `Xenova/all-MiniLM-L6-v2` sentence embeddings run in-browser in a Web Worker (`lib/embedWorker.js`) for Better Spotify podcast recommendations; model downloaded from the HF hub on first use, no key
- **multpl.com**: Scraped server-side (BeautifulSoup, Cloud Function `fetch_pe_data`) for S&P 500 P/E and CAPE data
- **Metro Vancouver municipal/tourism event sources**: Scraped server-side (`.ics` feeds, "The Events Calendar" REST API, JSON-LD, Port Moody "Events at a Glance" page, Port Coquitlam Drupal calendar view, Destination Vancouver's public Sanity CMS query) for Events — Coquitlam, Port Moody (calendar + signature events), Port Coquitlam, Tourism Coquitlam, Destination Vancouver, Metro Vancouver Regional Parks, Tourism Burnaby, New Westminster
- **Google Geocoding API**: Server-side geocoding of event addresses without lat/lng (Events)
- **ScraperAPI**: Proxy for scraping retailer pages that block direct server-side requests (Price Tracker)
- **Resend**: Transactional email API for price-drop alerts (Price Tracker)
- **Tavily**: Web search API for the Price Tracker's retailer-discovery button (Google Custom Search is closed to new signups; Brave dropped its no-card free tier)
- **Google Routes API**: Server-side walking/transit directions with waypoint optimization (`walk_directions` Cloud Function, City Walk Planner) — must be enabled both as a GCP project API and in the Maps API key's own API restrictions
- **Claude API**: Sites and Bites guide generation (`generate_destination`, streamed JSON Lines)
- **Places API (New) Text Search**: verifies and geolocates Sites and Bites places (Enterprise tier fields)
- **BodyParts3D** (DBCLS, CC BY-SA 2.1 JP): body and brain meshes for the Science explorer, converted to meshopt GLBs in `frontend/public/science/models/` (credit shown in the explorer)
- **NeuroMorpho.Org**: human CA1 pyramidal neuron reconstruction (`public/science/neurons/ca1-human.json`)
- **RCSB Protein Data Bank**: protein structures fetched at runtime (Science topic pages via 3Dmol.js; explorer renders its own backbone)
- **Ensembl REST**: chromosome bands and APP/MAPT coding starts, baked into `data/science/genome.js`
- **Places API (New) Nearby Search**: Server-side POI discovery by category (`nearby_places` Cloud Function, City Walk Planner)

## Commands

```bash
cd frontend && npm run dev      # Dev server (127.0.0.1:5173)
cd frontend && npm run build    # Production build
firebase deploy                 # Deploy everything (from project root)
firebase deploy --only hosting  # Deploy just the frontend
firebase deploy --only firestore:rules  # Deploy security rules
cd science && cargo test --workspace --release   # Physiology engine tests (needs Xcode CLT)
cd frontend && npm run build:engine   # Rebuild engine.wasm after changing the Rust engine (commit the .wasm)
cd frontend && npm test               # Vitest (engine wrapper tests run against the real engine.wasm)
~/.juliaup/bin/julia science/reference/julia/smith2004_cellml.jl  # Regenerate Julia reference data
```

## Physiology engine (`science/`)

Long-term project: an interactive, physics-based, data-validated model of the human body (education first, research later), to become its own site. Rust engine compiled to WASM; React page on top. Rules (see `science/README.md`): every equation/parameter cited and DOI-verified; test-first; physics + independent-reference (Julia, generated mechanically from official CellML files by `reference/julia/cellml_to_julia.py`) + validation tests against published results and human data; tolerances fixed before results; misses are documented as known discrepancies (`#[ignore = "known discrepancy …"]`), never loosened. Work happens on the `human-body-model` branch.

## Spotify Dev Mode Limitations

The Spotify app is in Development Mode, which means:
- Search API `limit` capped at 10 per request
- `/artists/{id}/related-artists` returns 403
- `/artists/{id}/top-tracks` returns 403
- Workaround: search-based discovery with multiple query strategies and random offsets

## Git Hooks

Lob work hooks at `~/Lob/git-hooks/` require `/dev/tty` and block non-interactive commits/pushes. Bypass with:
```bash
git -c core.hooksPath=/dev/null commit -m "message"
git -c core.hooksPath=/dev/null push
```

## Pre-Commit Instructions

Before committing changes to GitHub, **always update the project reference files** in the Claude memory directory (`~/.claude/projects/-Users-davidcurie-Projects/memory/`):

1. **Update `pages-reference.md`** if any page was modified — reflect the current state of the code, not what it used to be.
2. **Create new reference files** if a new page or major feature was added.
3. **Update `MEMORY.md`** if project structure, env vars, commands, or conventions changed.
4. **Update this `CLAUDE.md`** file if routes, services, or project-level details changed.

These files are used for context in future sessions. Keep them accurate and concise.
