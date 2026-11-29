# PlanMini

[English](README.en.md) | [简体中文](README.md)

Local-first, zero-backend web project scheduler — a lightweight open-source subset of MS Project
core: CPM scheduling, WBS tree, Gantt chart, and Excel / .mpp interop, running entirely in the
browser.

## Why PlanMini

Open-source scheduling tools typically come in two shapes: self-hosted project management suites
that require a server, a database, and user accounts, or desktop applications with their own file
formats. PlanMini takes a third position:

- **Browser only.** The production build is a set of static files. Serve it from any static host,
  install it as a PWA, or load it as an unpacked Chrome/Edge MV3 extension — no server process is
  involved at any point.
- **A real scheduling engine.** A forward/backward CPM pass computes early/late dates, the
  critical path, and total float, with four dependency types (FS/SS/FF/SF), positive and negative
  lag in working days, and ASAP/SNET/MSO/FNET constraints. Dates are computed, not drawn.
- **Local-first by construction.** No login, no cloud sync. Projects persist to the browser's
  IndexedDB; backup and restore are a project JSON file you own. Native .mpp files are converted
  by an optional sidecar bound to 127.0.0.1 only, in memory, so plan data never leaves the
  machine.

## Features

- Single-project management: create a project (name / start date / 5x8, 6x8, 7x8 calendar
  templates; four built-in classic templates — software development, product launch, marketing
  campaign, website revamp, see `docs/TEMPLATES.md`), autosave, and project JSON import/export
  for backup and restore;
- WBS tree table: tasks / subtasks / milestones; inline editing of name, duration, start, finish,
  predecessors, assignee, progress, and notes; drag-resizable columns remembered in localStorage;
  indent / outdent; drag reorder; copy & paste; a manual star flag for watch items; virtualized
  scrolling sized for 5,000-task plans;
- Automatic scheduling: FS/SS/FF/SF dependencies with positive/negative lag in working days;
  ASAP/SNET/MSO/FNET constraints; CPM forward/backward pass; critical-path highlighting; total
  float (with a near-critical threshold, default 5 working days, configurable 1–20); non-working
  days roll over; circular dependencies are rejected. Editing the Start column writes an SNET
  constraint and warns when a predecessor pushes the date later; editing the Finish column
  back-calculates duration in working days;
- Gantt chart: day / week / month / quarter zoom; task bars, summary bars, milestones, and
  progress fill; task names on bars; dependency arrows; a today line; non-working-day shading;
  synchronized scrolling and collapse between the tree and timeline panels;
- Gantt editing by drag: move a bar (writes an SNET constraint), drag the right edge to change
  duration, drag between bar endpoints to create a dependency, click an arrow and press Delete
  to remove it;
- Local file import: MS Project XML (recommended) or Excel (.xlsx/.xlsm) into a new project, with
  column mapping and two modes — reschedule by dependencies (default) or keep imported dates;
  native .mpp is supported through the optional local converter (see Quick Start);
- Excel export: four worksheets (task list, dependencies, project calendar, export notes);
  standard export with real date cells plus a Feishu-compatible export with dates as text; the
  Critical Path column distinguishes manual flags ("Yes (manual)") from the computed critical
  flag;
- Gantt image export: the full project timeline as high-resolution PNG (2x) or vector SVG, with
  title, legend, timeline, task rows, dependency arrows, and manual flags — browser APIs only,
  no additional dependencies;
- PWA: all static assets are precached on the first online visit; the app reloads offline and can
  be installed to the desktop;
- Undo/redo, keyboard shortcuts, and accessibility (axe scans report no serious/critical
  violations).

Out of scope (roadmap): resource management, baselines, printing/PDF, multi-project portfolios,
multi-user collaboration, and cloud sync (native .mpp is covered by the optional local
converter).

## Quick Start

Requirements: Node >= 23 (the repo scripts run TypeScript natively on Node) and pnpm 9
(`corepack enable` or `npm i -g pnpm`).

### Dev server

```bash
pnpm install
pnpm dev            # http://localhost:5173
```

Production build and local preview:

```bash
pnpm build                                      # builds all packages + apps/web/dist (PWA included)
pnpm --filter @planmini/web exec vite preview   # preview the production build
```

To explore a 20-task sample project, import `fixtures/sample-project.planmini.json` (Projects
page → Import JSON), or seed it into a dedicated browser profile:

```bash
pnpm seed:sample     # seed the sample into a persistent Chromium profile
pnpm demo:sample     # open the demo in the same profile
```

On macOS, the `*.command` scripts at the repo root run the app without a terminal: the first run
installs dependencies and builds, then serves the production build at http://localhost:4173 and
opens the browser.

### PWA

After deploying the production build, the first online visit precaches all static assets. The app
then works offline and can be installed from the browser address bar (Chrome/Edge: install icon
in the address bar; Safari: File → Add to Dock). `pnpm check:offline` verifies the offline path
against a preview server with three offline assertions.

### Chrome / Edge MV3 extension

```bash
pnpm build:extension
```

Produces `apps/web/dist-extension/` (load it via "Load unpacked" with developer mode enabled) and
`dist-extension.zip` at the repo root. Clicking the toolbar icon opens the app in a new tab. The
extension runs offline with no local service; its data lives under the extension origin and is
independent from the web app — migrate via Export JSON → Import JSON. The artifact version is
injected from the top version section of `CHANGELOG.md`, so extension and web builds always share
the same version number. Details: `docs/EXTENSION.md`.

### Native .mpp converter (optional sidecar)

```bash
pnpm fetch:mpp       # one-time setup
```

Downloads a portable JDK 17 plus MPXJ (Apache-2.0) into `.local/mpp-converter/` (~300–400 MB,
gitignored) and builds a small conversion service. The import wizard detects .mpp files and calls
this sidecar automatically; it binds to 127.0.0.1:8377 only and converts in memory, so file
contents never leave the machine. The extension build adds a single host permission for this
local endpoint (`http://127.0.0.1:8377/*`). Field mapping, Windows setup, and troubleshooting:
`docs/MPP-CONVERTER.md`.

## Excel and Feishu export

"Export Excel" offers two variants of the same workbook (task list with 12 columns, dependencies,
project calendar, export notes):

- **Standard export** (preferred): date columns are real date cells formatted `yyyy-mm-dd`;
- **Feishu-compatible export**: date columns are `YYYY-MM-DD` text, a fallback for date
  recognition issues on the Feishu (Lark) side.

The Critical Path column distinguishes a manual watch flag ("Yes (manual)") from the computed
critical flag ("Yes"). The data area contains no merged cells, formulas, macros, external links,
or Excel tables, so the file imports cleanly into Feishu Sheets or Feishu Base (Base supports a
Gantt view over the start/finish fields).

The Feishu path is a manual import: download the .xlsx and upload it in Feishu. Step-by-step
instructions and a per-item acceptance checklist are in `docs/FEISHU-IMPORT.md`. Automated
read-back verification of the exported workbook is available via `pnpm verify:excel`.

## Documentation

| Document                                                                        | Contents                                                                                  |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [USER-GUIDE.md](docs/USER-GUIDE.md)                                             | User manual: create a project → enter tasks → Gantt editing → import/export → backup      |
| [EXTENSION.md](docs/EXTENSION.md)                                               | Chrome/Edge MV3 extension: packaging, deployment, .mpp import inside the extension        |
| [MPP-CONVERTER.md](docs/MPP-CONVERTER.md)                                       | Optional local .mpp converter: install, run, field mapping, security surface              |
| [TEMPLATES.md](docs/TEMPLATES.md)                                               | Built-in project templates                                                                |
| [FEISHU-IMPORT.md](docs/FEISHU-IMPORT.md)                                       | Importing the exported Excel into Feishu Sheets/Base, with a manual UAT checklist         |
| [本地文件导入方案.md](docs/本地文件导入方案.md)                                 | MS Project XML / Excel import rules and .mpp migration paths                              |
| [TEST-PLAN.md](docs/TEST-PLAN.md)                                               | Test plan, E2E matrix, and accessibility coverage                                         |
| [技术方案与Agent交接文档.md](docs/技术方案与Agent交接文档.md)                   | Full technical design: requirements, scheduling algorithm, architecture, milestones       |
| [reports/](docs/reports/)                                                       | Milestone acceptance reports (M0–M8), performance benchmark (PERF.md), offline verification |
| [CHANGELOG.md](CHANGELOG.md)                                                    | Release history; also the version source for web/extension builds                         |
| [DECISIONS.md](DECISIONS.md)                                                    | Implementation decision log and deviations                                                |

## Development

```bash
pnpm install
pnpm verify           # lint + typecheck + unit tests + build (quality gate)
pnpm verify:excel     # Excel export read-back verification
pnpm e2e              # Playwright E2E (Chromium / WebKit / Firefox)
pnpm build:extension  # build the MV3 extension artifact
```

Before running E2E for the first time, install the browsers:

```bash
pnpm --filter @planmini/web exec playwright install chromium webkit firefox
```

Other scripts defined in `package.json`: `pnpm test` (unit tests), `pnpm lint`, `pnpm typecheck`,
`pnpm perf` (1,000-task benchmark: first load, scheduling, scroll fps), `pnpm check:offline`,
`pnpm gen:icons`, `pnpm fetch:mpp` / `pnpm verify:mpp` / `pnpm verify:mpp-web`,
`pnpm verify:extension`, and `pnpm release:ext` for extension release cuts.

### Repository layout

pnpm workspace with three packages:

- `packages/core` — pure TypeScript domain layer: calendars, task tree, CPM scheduling engine; no
  DOM dependencies, unit coverage >= 90%;
- `packages/importer` — MS Project XML and Excel parsing; `packages/exporter` — ExcelJS workbook
  generation; both are built around the core types;
- `apps/web` — React 18 + Vite + Tailwind + Zustand/Immer + Dexie + react-router. The WBS tree
  uses `@tanstack/react-virtual`; the Gantt chart is hand-rolled SVG with layered rendering (grid
  → bars → dependency arrows) clipped to the virtual window. All mutations go through
  `projectStore.updateProject()`, and a failed reschedule keeps the last valid result.
  Persistence is Dexie (IndexedDB) with autosave; ExcelJS is dynamically imported at export time
  so it stays out of the main bundle.

Unit tests run with Vitest (the suite runs twice, under two time zones); E2E and accessibility
checks run with Playwright. The build output is pure static files (`apps/web/dist`) precached via
vite-plugin-pwa. No commercially licensed libraries are used.

### Optional desktop shell (Tauri)

The shipped deliverables are the web/PWA build and the MV3 extension. A Tauri 2 shell is not
prebuilt; to make one, add `@tauri-apps/cli`, initialize `apps/desktop` with `frontendDist`
pointing at `../web/dist` (window 1280x800, minimum 1024x700, dialog/fs/shell plugins), then run
`pnpm tauri build` per platform (requires Rust cargo >= 1.80). No code signing, notarization, or
auto-update.

## License

Released under the MIT License. See [LICENSE](LICENSE).
