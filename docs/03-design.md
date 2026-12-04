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
│  + "vs avg" column                │  rows: pay dot · Δ exposure · share  │
│  ● threshold handle (drag)        │  + 4-yr pay, breadth, shared occ.    │
└───────────────────────────────────┴──────────────────────────────────────┘
```

**From the proposal's three views to four.** The proposal named a map, parallel coordinates and an occupation drill-down, with the alternatives as a "comparison". The comparison needs its own space (pay, exposure difference, share, coverage per alternative), so it became view 4; the analytics are the ones the proposal describes.

**No scrolling views.** No view has an internal scrollbar. The occupation view would be the only candidate (majors link to up to 36 occupations), so for lists longer than 15 the rows get thinner (down to 8 px) and the labels smaller, and the view keeps the height of about 15 rows; full names are in the tooltip. We rejected an internal scroll area because it hides part of the list and the threshold context.

## Views and encodings

| View | Marks | Channels | Why |
|---|---|---|---|
| **1 Major map** | points (majors); arrows (PCA loadings) | position = 2-D projection; colour hue = role (selected / alternative / other / brushed); **aqua ring** = linked to the chosen occupation (independent of the role, so a selected or alternative major can show both); **hollow** = fewer than 3 reporting institutions; black ring = member of focus field; dashed blue lines = anchor → alternatives | Position is the most accurate channel for similarity (T1). Equal units on both axes in PCA/MDS, so distances are not distorted. Arrows turn abstract components into readable directions ("up = higher pay"). Hollow marks make coverage visible without a new view (T8). |
| **2 Major profiles** | polylines | vertical position on 8 aligned axes (1-yr pay, 4-yr pay, exposure, language, image, occupations [log], institutions [log], share above threshold); hue = same roles as view 1; aqua halo = linked to the chosen occupation; brushed ranges labelled with their limits | Shows the raw values behind a point (T2, T7). Log scales for the two skewed counts. Missing 4-year pay = a gap in the line, never an invented value. |
| **3 Occupation exposure** | bars (histogram of all 463 occupations); dots (anchor's occupations); vertical lines | x = exposure (shared scale); filled dot = above threshold, hollow = at or below; aqua = chosen occupation; orange line + handle = threshold; dotted orange line = major's average (its index); "vs avg" = occupation minus that average; neutral histogram with its count scale | Answers Q2 directly: spread, maximum and position of each occupation against the global distribution and the major's mean (T4). Because the index *is* the mean, "vs avg" shows which occupations pull it up or down, and the text names the two furthest above and the one furthest below. |
| **4 Comparable majors** | rows with dots and bars | x position of pay dot (orange tick = anchor's pay); diverging bar from zero for exposure difference (left = lower); grey bar = share above threshold; red ⚠ = low coverage; second line = 4-yr pay, number of occupations and occupations shared with the selected major; aqua dot = shares the chosen occupation | A compact ranked table where every column uses position/length (T6, T8). Exposure is shown but **not** used to rank. |

**Colour.** Categorical roles use three hues (orange `#f47230` selected, blue `#257de0` alternatives, aqua `#00b894` linked to occupation). We checked them with a palette validator that simulates colour-vision deficiencies in the OKLab space: all pairs pass (worst pair orange–aqua, ΔE 12.6 under deuteranopia, 10.8 under tritanopia; the target is ≥ 8), and the normal-vision separation is ΔE ≥ 23. Orange and aqua have less than 3:1 contrast against white, so they are never the only cue: they always come with labels, legends, rings or tooltips. All other majors are neutral grey; brushed majors are dark grey. Colour is never the only cue: roles are also shown by size, line width, labels and position in the alternatives list. Every view has a legend.

## Coordination (all bidirectional)

All views read one shared `state` object (`src/web/app.mjs`); every interaction updates it and re-renders all views.

| Interaction | Where | Effect on other views |
|---|---|---|
| Click a point / line / row | 1, 2, 4 | Selects the **anchor**: highlighted orange everywhere, occupation view lists its occupations, nearest-neighbour search runs, view 1 draws links to alternatives |
| Hover | 1, 2, 4 | The same major is outlined in every view + tooltip |
| Rectangle brush | 1 | Brushed majors stay dark in 1 and 2, others fade; summary text compares the group with all majors |
| Axis brush (one or more axes) | 2 | Same focus set as above (intersection of all brushes) — fades points in view 1 |
| Click an occupation | 3 | All majors linked to that occupation get an aqua ring (view 1), an aqua halo (view 2) and an aqua dot (view 4), on top of their role colour |
| Drag the threshold handle, click the histogram, or use the slider | 3 | Share above threshold is recomputed for all 285 majors → PCP axis 8, bars in view 4. Dragging starts only from the handle or the histogram, so the line never blocks clicks on occupation dots |
| Focus field | global | Field members ringed in view 1, others faded in 1 and 2; three most distinctive majors labelled and listed |
| Match features / direction / min. institutions | 4 | Re-runs the search; links in view 1 and highlights in view 2 update |
| Layout / features / MDS weight | 1 | Recomputes the projection (see `04-algorithms.md`); a map brush keeps its majors across layouts and the map says so |
| Reset all | global | Restores every setting to its default (selection, brushes, field, threshold 1.00, PCA, 6 features, MDS weight 0.30, feature directions on, match on all three, any exposure, 3+ institutions) |

## Analytics triggered by visual interaction

1. **Nearest-neighbour search for alternatives** — triggered by clicking a major in views 1, 2 or 4.
2. **Threshold share for all majors** — triggered by dragging the threshold line in view 3.
3. **Within-field distinctiveness** — triggered by selecting a major (its rank in its field) or choosing a focus field (top-3 labelled on the map). Deviations are expressed in standard deviations computed **across all majors**, and the interface says so: many fields have only 3–5 majors, so a within-field standard deviation would be unstable.
4. **Group summary** — triggered by brushing in views 1 or 2.
5. **Projection recomputation** — triggered by toggling features or moving the MDS weight slider.

## Dimensionality-reduction interactions (Sacha et al., 2017)

| Scenario | Implemented? | How |
|---|---|---|
| Data selection and emphasis | ✔ | select, hover, rectangle brush, field focus on the projection |
| Feature selection and emphasis | ✔ | "Features" menu: choose which of the 9 standardized features enter PCA/MDS (6 by default); the layout is recomputed immediately |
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
| Matching on shared occupations | 88.9% of major pairs share no occupation, so the measure is zero for most pairs; and because a major's exposure is the mean of its occupations, majors that share occupations tend to share exposure, which again defeats Q3. We show the number of shared occupations in view 4 instead |
| Normalizing outlier deviations within each field | Unstable for fields with 3–5 majors; we use global standard deviations and state this in the interface |
| Internal scroll in the occupation view | Hides part of the list and the threshold; replaced by adaptive row height |
| Making every map point a keyboard tab stop | 285 tab stops would make keyboard use slower, not easier; every major is reachable from the "Find a major" list, and occupations and alternatives are focusable |
| Hiding low-coverage majors | Users still look for them; we mark them instead and let the user decide with the filter |

## Informal tests

- **Automated UI test** (`scripts/ui-test.mjs`, Playwright): 11 checks with assertions — data loads; a selection updates all four views; clicking a profile line selects; a chosen occupation rings every linked major, including the selected one; dragging the threshold handle recomputes the shares while dots next to the line stay clickable; an axis brush reports 13 majors and median coverage 7 vs 22; a map brush survives a layout change with a notice; "lower" returns only lower-exposure alternatives; a 36-occupation major does not enlarge view 3; Reset all restores every setting and control; no console errors.
- **Unit tests** (`scripts/test-analysis.mjs`): 12 tests of the analytics on synthetic data, including tie-aware Spearman against a reference value.
- **Narrow screen:** below 1000 px the views stack in one column; checked at 900 px.
- **Self-test against the analysis path** (`02-abstraction.md`): every step is reachable in ≤ 3 interactions from the previous one.
- **Planned test with an advisor/student (not yet run).** Tasks: (1) find the closest lower-exposure alternative to Accounting with at least 10 institutions; (2) say whether its earnings are reliable and why; (3) explain why a lower exposure does not mean a safer job. Record completion, errors, time and comments.
