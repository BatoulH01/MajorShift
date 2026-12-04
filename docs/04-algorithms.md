# 04 · Algorithms and implementation

All analytics live in `src/web/analysis.mjs` as pure functions (no DOM), so the browser and `scripts/evaluate.mjs` run exactly the same code. The interface (`src/web/app.mjs`) only calls them and draws SVG. No external libraries are used.

## Data flow

```
CSV files ──parseCsv──▶ prepareData (join on cip4, derive min/max/range/breadth)
                              │
                              ▼
                     majors[] (285 objects) ──▶ state (anchor, occupation, threshold, brushes, field, layout…)
                              │                         │ every interaction mutates state
                              ▼                         ▼
         project / projectMds / nearestMajors / aboveThreshold / fieldOutliers / groupSummary
                              │
                              ▼
          render(): drawMap · drawParallel · drawOccupations · drawAlternatives · renderInsights
```

## Dimensionality reduction

### PCA (default)

- **Input (default):** 6 features per major — 1-yr pay, overall exposure, language exposure, image exposure, number of occupations, range of occupation exposure. Three more are available in the "Features" menu: 4-yr pay, lowest and highest occupation exposure (minimum 2 features).
- **Preprocessing:** each feature is z-scored; missing values (8 four-year salaries, when that feature is on) are set to the mean (z = 0).
- **Method:** covariance matrix, eigen-decomposition with the cyclic Jacobi method (exact for small symmetric matrices); the two leading eigenvectors give the axes. Signs are fixed so that the largest loading on each axis is positive, which keeps the layout stable when features change.
- **Loadings** (correlation of each feature with each component) are drawn as arrows and summarize each axis in its label. Each component is a linear combination of **all** selected features; the label only names the dominant ones.
- **Result (default):** PC1 explains 50.0% and PC2 20.0% of the variance (70.0%). PC1 is dominated by overall exposure (0.93), language exposure (0.86) and, negatively, the range of occupation exposure (−0.79): majors on the right have uniformly highly exposed occupations, majors on the left have mixed occupations. PC2 is dominated by 1-yr pay (0.94), then image exposure (0.45).

#### Why 6 features and not 9 (feature-set comparison)

The first version used all 9 features. Several are strongly inter-correlated (Spearman ρ: 1-yr vs 4-yr pay 0.90; overall exposure vs language 0.92 and vs lowest occupation exposure 0.91), and 6 of the 9 are exposure measures, so exposure was over-weighted by construction. We compared three sets (`node scripts/evaluate.mjs`, section `ablation`):

| Feature set | Variance PC1 + PC2 | PC1 dominated by | PC2 dominated by | recall@10 in its own feature space |
|---|---|---|---|---|
| all 9 | 48.5% + 22.8% | exposure 0.96, lowest occ. 0.96, language 0.89 | 1-yr pay 0.94, 4-yr pay 0.92 | 43.4% |
| **balanced 6 (default)** | 50.0% + 20.0% | exposure 0.93, language 0.86, range −0.79 | 1-yr pay 0.94, image 0.45 | 42.7% |
| compact 4 (pay, exposure, breadth, range) | 48.1% + 25.0% | range 0.93, breadth 0.74, exposure −0.71 | 1-yr pay 1.00 | 55.5% |

The balanced set removes the duplicates but keeps nearly the same map and readability, so it is the default. The compact set preserves neighbourhoods better (fewer dimensions to squeeze into 2-D) but its first axis becomes "occupational breadth versus exposure", which is less useful for Q1 and Q3. Users can reproduce any of these sets with the "Features" menu.

### Classical MDS (alternative)

- **Distance:** d(i, j) = (1 − w) · RMS(z_i − z_j) + w · (1 − Jaccard(occupations_i, occupations_j)), with the same z-scored features as PCA and w = 0.3 by default (slider 0–1).
- **Method:** Torgerson double-centring of the squared distances, then the two leading eigenvectors by power iteration with deflation (285×285 matrix). Results are cached per (features, w).
- **Why offered:** it is the only layout that uses *shared occupations*, i.e. "majors that lead to the same jobs".

### Comparison (neighbourhood preservation, recall@10)

Share of each major's 10 nearest neighbours under the high-dimensional distance that are also among its 10 nearest on the 2-D layout (`neighborhoodRecall`).

Computed with the default 6 features.

| Reference distance | Earnings × exposure baseline | PCA | MDS |
|---|---|---|---|
| numeric only (w = 0) | 34.7% | 42.7% | 42.7% |
| composite, w = 0.3 (default) | 33.9% | 40.8% | 42.0% |
| composite, w = 0.6 | 30.4% | 34.6% | 35.6% |
| occupations only (w = 1) | 15.2% | 14.9% | 28.6% |

Both projections beat the two-variable baseline. PCA and MDS are equivalent while numeric features dominate, so **PCA is the default**: it is faster and its axes can be explained with loadings. MDS becomes clearly better only when shared occupations dominate the distance (w = 1), which is why we keep it as an option with the weight slider. These numbers measure consistency with the chosen distance, not advising quality.

**Rejected:** t-SNE/UMAP (stochastic, non-interpretable axes, hyper-parameters to explain, no gain expected at n = 285); pure Jaccard MDS as default (many pairs share no occupation and get identical distance 1).

## Analytics triggered by interaction

| Computation | Trigger | Algorithm | Goal |
|---|---|---|---|
| `nearestMajors` | click a major (views 1, 2, 4); change match features, direction or coverage | Z-score the chosen matching features (default 1-yr pay, 4-yr pay, breadth) over majors that have them; Euclidean distance ÷ √k to the anchor; keep candidates with ≥ *min* institutions and, if requested, lower/higher exposure; return the 6 closest, each with the number of occupations it shares with the anchor. If the anchor lacks 4-year pay, that feature is dropped. | Q3: comparable alternatives whose exposure can then be compared. Exposure is **excluded** from the distance on purpose, and so are shared occupations (88.9% of pairs share none; see `03-design.md`). The relation is not symmetric: a top-6 list depends on how crowded each major's neighbourhood is (e.g. Industrial Engineering is 6th for Computer Science, Computer Science is 15th for Industrial Engineering, at the same distance 0.30). |
| `aboveThreshold` for all majors | drag the threshold line / slider | Count linked occupations with exposure strictly greater than *t*; divide by the number of scored occupations | Q2: how much of a major's occupational range is highly exposed; updates PCP axis and alternatives |
| `fieldOutliers` | select a major, or choose a focus field | Z-score features over **all** majors (a within-field SD would be unstable for fields of 3–5 majors); field centroid = mean of members; RMS distance of each member to the centroid; report the feature with the largest absolute deviation; fields with < 3 majors are not ranked | Q1: which majors stand out within their field, and why |
| `groupSummary` | rectangle brush (view 1) or axis brushes (view 2) | Intersection of all brushes; medians of pay, exposure, breadth and number of institutions vs all majors; top fields | T7, T8: describe a user-defined group and how well it is measured |
| `project` / `projectMds` | layout change, feature toggle, weight slider | see above | DR feature selection, parameter tuning, type selection |

## Performance

Measured with `node scripts/evaluate.mjs` (median of 9–101 runs) on the development machine (Intel Xeon 2.10 GHz, Node 22). Rendering time is excluded. **To do before the exam:** re-run the script on the demo laptop and replace these values.

| Operation | Median time |
|---|---|
| PCA, 6 features (default) | 0.4 ms |
| PCA, 9 features | 0.8 ms |
| Composite distance matrix (285×285) | 5.5 ms |
| MDS embedding | 65 ms (20 ms in an earlier run on the same machine: shared cloud CPU) |
| Nearest-neighbour query | 0.18 ms |
| Threshold share for all 285 majors | 0.12 ms |
| Field outliers for all 37 fields | 8.7 ms |

All computations are fast enough to run on every interaction, including continuous dragging of the threshold.

## Verification

- `scripts/evaluate.mjs` asserts the record counts (285 / 1,505 / 463), that `n_occupations` matches the crosswalk, that every major's index equals the mean of its occupations, that neighbours are sorted by distance, that "lower" alternatives all have lower exposure and respect the coverage filter, and that no occupation is counted above its own maximum. It prints **every number used in the docs and the report**: tie-aware Spearman correlations, the widest within-major range (3.66, Drama; 4.20 is the span of all occupations), the share of major pairs with no shared occupation (88.9%), the feature-set comparison, recall@10 for each *w*, the Accounting scenario, the brushed group and the timings.
- `scripts/test-analysis.mjs`: 12 unit tests of `analysis.mjs` on synthetic data (CSV parsing, z-scores, tie-aware ranks and Spearman against a reference value, derived attributes, strict threshold, nearest-neighbour order and filters, PCA, MDS recovering an exact 2-D configuration, Jaccard distance, field outliers, group summary).
- `scripts/ui-test.mjs`: 11 browser checks of the coordinated views with Playwright (see `03-design.md`).
- **Correction log:** an earlier version reported ρ = 0.68 between breadth and range because ties were not averaged; the tie-aware value is 0.74. Correlations are now computed only with `spearman()` in `analysis.mjs`.
