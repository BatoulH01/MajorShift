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

- **Input:** 9 features per major — 1-yr pay, 4-yr pay, overall/language/image exposure, number of occupations, min/max/range of occupation exposure. The user can switch any feature off (minimum 2).
- **Preprocessing:** each feature is z-scored; missing values (8 four-year salaries) are set to the mean (z = 0).
- **Method:** covariance matrix (9×9), eigen-decomposition with the cyclic Jacobi method (exact for small symmetric matrices); the two leading eigenvectors give the axes. Signs are fixed so that the largest loading on each axis is positive, which keeps the layout stable when features change.
- **Loadings** (correlation of each feature with each component) are drawn as arrows.
- **Result on all 9 features:** PC1 explains 48.5% and PC2 22.8% of the variance (71.3% total). PC1 loads on exposure (0.96), minimum occupation exposure (0.96), language (0.89), image (0.76) and negatively on exposure range (−0.73); PC2 loads on 1-yr pay (0.94) and 4-yr pay (0.92). The two axes therefore read as *exposure* and *earnings*.

### Classical MDS (alternative)

- **Distance:** d(i, j) = (1 − w) · RMS(z_i − z_j) + w · (1 − Jaccard(occupations_i, occupations_j)), with the same z-scored features as PCA and w = 0.3 by default (slider 0–1).
- **Method:** Torgerson double-centring of the squared distances, then the two leading eigenvectors by power iteration with deflation (285×285 matrix). Results are cached per (features, w).
- **Why offered:** it is the only layout that uses *shared occupations*, i.e. "majors that lead to the same jobs".

### Comparison (neighbourhood preservation, recall@10)

Share of each major's 10 nearest neighbours under the high-dimensional distance that are also among its 10 nearest on the 2-D layout (`neighborhoodRecall`).

| Reference distance | Earnings × exposure baseline | PCA | MDS |
|---|---|---|---|
| numeric only (w = 0) | 35.1% | 43.4% | 43.4% |
| composite, w = 0.3 (default) | 34.0% | 41.0% | 41.2% |
| composite, w = 0.6 | – | 34.6% | 34.5% |
| occupations only (w = 1) | – | 15.3% | 28.6% |

Both projections beat the two-variable baseline. PCA and MDS are equivalent while numeric features dominate, so **PCA is the default**: it is faster and its axes can be explained with loadings. MDS becomes clearly better only when shared occupations dominate the distance (w = 1), which is why we keep it as an option with the weight slider. These numbers measure consistency with the chosen distance, not advising quality.

**Rejected:** t-SNE/UMAP (stochastic, non-interpretable axes, hyper-parameters to explain, no gain expected at n = 285); pure Jaccard MDS as default (many pairs share no occupation and get identical distance 1).

## Analytics triggered by interaction

| Computation | Trigger | Algorithm | Goal |
|---|---|---|---|
| `nearestMajors` | click a major (views 1, 2, 4); change match features, direction or coverage | Z-score the chosen matching features (default 1-yr pay, 4-yr pay, breadth) over majors that have them; Euclidean distance ÷ √k to the anchor; keep candidates with ≥ *min* institutions and, if requested, lower/higher exposure; return the 6 closest. If the anchor lacks 4-year pay, that feature is dropped. | Q3: comparable alternatives whose exposure can then be compared. Exposure is **excluded** from the distance on purpose. |
| `aboveThreshold` for all majors | drag the threshold line / slider | Count linked occupations with exposure strictly greater than *t*; divide by the number of scored occupations | Q2: how much of a major's occupational range is highly exposed; updates PCP axis and alternatives |
| `fieldOutliers` | select a major, or choose a focus field | Z-score features over all majors; field centroid = mean of members; RMS distance of each member to the centroid; report the feature with the largest absolute deviation; fields with < 3 majors are not ranked | Q1: which majors stand out within their field, and why |
| `groupSummary` | rectangle brush (view 1) or axis brushes (view 2) | Intersection of all brushes; medians of pay, exposure, breadth vs all majors; top fields | T7: describe a user-defined group |
| `project` / `projectMds` | layout change, feature toggle, weight slider | see above | DR feature selection, parameter tuning, type selection |

## Performance

Measured with `node scripts/evaluate.mjs` (median of 9–101 runs) on an Intel Xeon 2.10 GHz, Node 22. Rendering time is excluded; the full re-render of all four SVG views was always below one animation frame in Chrome during the walkthrough.

| Operation | Median time |
|---|---|
| PCA, 9 features | 1.1 ms |
| PCA, 5 features | 0.4 ms |
| Composite distance matrix (285×285) | 5.8 ms |
| MDS embedding | 20.1 ms |
| Nearest-neighbour query | 0.16 ms |
| Threshold share for all 285 majors | 0.12 ms |
| Field outliers for all 37 fields | 12.9 ms |

All computations are fast enough to run on every interaction, including continuous dragging of the threshold.

## Verification

`scripts/evaluate.mjs` asserts the record counts (285 / 1,505 / 463), that `n_occupations` matches the crosswalk, that PCA and MDS coordinates are finite, that neighbours are sorted by distance, that "lower" alternatives all have lower exposure and respect the coverage filter, and that no occupation is counted above its own maximum. It prints the numbers used in this document.
