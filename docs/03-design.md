# 03 · Visual encoding and interaction design

![MajorShift overview](img/fig1-overview.png)

## Layout (mockup)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Find a major ▾   Focus field ▾   [Clear brushes] [Reset all]   status   │  global controls
├───────────────────────────────────┬──────────────────────────────────────┤
│ 1 MAJOR MAP  (PCA | MDS | pay×exp)│ 2 MAJOR PROFILES (parallel coords)   │
│  points = majors, arrows = PCA    │  8 axes, brush on any axis           │
│  loadings, rectangle brush        │                                      │
│  [field-outlier / anchor summary] │  [brushed-group summary]             │
├───────────────────────────────────┼──────────────────────────────────────┤
│ 3 OCCUPATION EXPOSURE             │ 4 COMPARABLE MAJORS                  │
│  histogram of all occupations     │  match on ☑pay1 ☑pay4 ☑breadth       │
│  dot plot of anchor's occupations │  direction: any | lower | higher     │
│  ── draggable threshold line ──   │  rows: pay dot · Δ exposure · share  │
└───────────────────────────────────┴──────────────────────────────────────┘
```

The four views fit a 1440×900 laptop screen without internal scrolling; the occupation view grows in height only for majors with many occupations (up to 36 rows), so the page scrolls instead of the view.

## Views and encodings

| View | Marks | Channels | Why |
|---|---|---|---|
| **1 Major map** | points (majors); arrows (PCA loadings) | position = 2-D projection; colour hue = role (selected / alternative / linked to chosen occupation / other / brushed); **hollow** = fewer than 3 reporting institutions; black ring = member of focus field; dashed blue lines = anchor → alternatives | Position is the most accurate channel for similarity (T1). Equal units on both axes in PCA/MDS, so distances are not distorted. Arrows turn abstract components into readable directions ("up = higher pay"). Hollow marks make coverage visible without a new view (T8). |
| **2 Major profiles** | polylines | vertical position on 8 aligned axes (1-yr pay, 4-yr pay, exposure, language, image, occupations [log], institutions [log], share above threshold); hue = same roles as view 1 | Shows the raw values behind a point (T2, T7). Log scales for the two skewed counts. Missing 4-year pay = a gap in the line, never an invented value. |
| **3 Occupation exposure** | bars (histogram of all 463 occupations); dots (anchor's occupations); vertical lines | x = exposure (shared scale); filled dot = above threshold, hollow = at or below; aqua = chosen occupation; orange line = threshold; dotted orange line = major's index | Answers Q2 directly: spread, maximum and position of each occupation against the global distribution and the major's mean (T4). |
| **4 Comparable majors** | rows with dots and bars | x position of pay dot (orange tick = anchor's pay); diverging bar from zero for exposure difference (left = lower); grey bar = share above threshold; red ⚠ = low coverage | A compact ranked table where every column uses position/length (T6, T8). Exposure is shown but **not** used to rank. |

**Colour.** Categorical roles use the first three hues of a colour-blind-safe categorical palette (orange `#f47230` selected, blue `#257de0` alternatives, aqua `#00b894` linked to occupation), validated for all pairs under deuteranopia, protanopia and tritanopia. All other majors are neutral grey; brushed majors are dark grey. Colour is never the only cue: roles are also shown by size, line width, labels and position in the alternatives list. Every view has a legend.

## Coordination (all bidirectional)

All views read one shared `state` object (`src/web/app.mjs`); every interaction updates it and re-renders all views.

| Interaction | Where | Effect on other views |
|---|---|---|
| Click a point / line / row | 1, 2, 4 | Selects the **anchor**: highlighted orange everywhere, occupation view lists its occupations, nearest-neighbour search runs, view 1 draws links to alternatives |
| Hover | 1, 2, 4 | The same major is outlined in every view + tooltip |
| Rectangle brush | 1 | Brushed majors stay dark in 1 and 2, others fade; summary text compares the group with all majors |
| Axis brush (one or more axes) | 2 | Same focus set as above (intersection of all brushes) — fades points in view 1 |
| Click an occupation | 3 | All majors linked to that occupation turn aqua in 1 and 2 |
| Drag threshold line or slider | 3 | Share above threshold is recomputed for all 285 majors → PCP axis 8, bars in view 4, histogram shading |
| Focus field | global | Field members ringed in view 1, others faded in 1 and 2; three most distinctive majors labelled and listed |
| Match features / direction / min. institutions | 4 | Re-runs the search; links in view 1 and highlights in view 2 update |
| Layout / features / MDS weight | 1 | Recomputes the projection (see `04-algorithms.md`) |

## Analytics triggered by visual interaction

1. **Nearest-neighbour search for alternatives** — triggered by clicking a major in views 1, 2 or 4.
2. **Threshold share for all majors** — triggered by dragging the threshold line in view 3.
3. **Within-field distinctiveness** — triggered by selecting a major (its rank in its field) or choosing a focus field (top-3 labelled on the map).
4. **Group summary** — triggered by brushing in views 1 or 2.
5. **Projection recomputation** — triggered by toggling features or moving the MDS weight slider.

## Dimensionality-reduction interactions (Sacha et al., 2017)

| Scenario | Implemented? | How |
|---|---|---|
| Data selection and emphasis | ✔ | select, hover, rectangle brush, field focus on the projection |
| Feature selection and emphasis | ✔ | "Features" menu: choose which of the 9 standardized features enter PCA/MDS; the layout is recomputed immediately |
| Parameter tuning | ✔ | MDS shared-occupation weight *w* (0–1) |
| Type selection | ✔ | PCA, classical MDS, or the non-projected earnings × exposure baseline |
| Annotation and labeling | partial | automatic labels for anchor and field outliers (not user-authored) |
| Data manipulation, defining constraints | ✘ | not needed for our tasks |

## Design principles applied

- **Overview first, zoom and filter, details on demand** (Shneiderman): map + PCP overview, brushing/field focus, tooltips and occupation detail.
- **Expressiveness and effectiveness** (Munzner): quantitative values on position or length only; hue only for categorical roles.
- **Layout enrichment for projections** (Nonato & Aupetit, 2019): loadings arrows, anchor–neighbour links and coverage marks make the projection interpretable rather than a "black box" scatter.
- **Show uncertainty where decisions are made:** coverage appears in the map (hollow), the PCP (axis) and the alternatives (⚠ and filter).

## Rejected alternatives

| Alternative | Why rejected |
|---|---|
| Colour the map by the 37 academic fields | Far beyond the number of distinguishable hues; replaced by field focus (ring + fade + labelled outliers) |
| t-SNE / UMAP | Non-linear axes cannot be explained with loadings, results depend on random seeds and perplexity, and with 285 items linear methods already preserve neighbourhoods comparably (see `04-algorithms.md`) |
| Occupation view as a text list (first prototype) | No sense of spread or of where the threshold falls; replaced by the dot plot with global histogram |
| Separate bar charts for each measure | Splits the comparison; the PCP shows all measures of one major along one line |
| Ranking alternatives by exposure | Would answer "least exposed major" instead of "comparable major with different exposure" (Q3) |
| Including exposure in the matching distance | Alternatives would all have similar exposure, defeating the comparison |
| Hiding low-coverage majors | Users still look for them; we mark them instead and let the user decide with the filter |

## Informal tests

- **Automated walkthrough** (Playwright, headless Chrome): select via dropdown, click occupation, drag threshold, brush an axis, brush the map, field focus, direction filter, switch PCA/MDS/baseline — no console errors; screenshots in `docs/img/`.
- **Self-test against the analysis path** (`02-abstraction.md`): every step is reachable in ≤ 3 interactions from the previous one.
- **Planned test with an advisor/student (not yet run).** Tasks: (1) find the closest lower-exposure alternative to Accounting with at least 10 institutions; (2) say whether its earnings are reliable and why; (3) explain why a lower exposure does not mean a safer job. Record completion, errors, time and comments.
