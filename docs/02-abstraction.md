# 02 · Data and task abstraction

## Dataset

Source: [TidyTuesday, 20 October 2026](https://rfordatascience.github.io/tidytuesday/data/2026/2026-10-20/readme.html), which combines U.S. College Scorecard earnings, the NCES/BLS CIP–SOC crosswalk and an occupational AI-exposure index (Felten et al.). Two tables, both copied unchanged into `src/web/data/`.

| Table | Items | Size | Key |
|---|---|---|---|
| `ai_salary_majors.csv` | 285 majors (4-digit CIP codes) | 13 attributes | `cip4` |
| `major_occupations.csv` | 1,505 major–occupation links, 463 distinct occupations (SOC codes) | 7 attributes | (`cip4`, `soc`) |

Dataset type: a **table of items (majors)** plus a **bipartite network** majors ↔ occupations, where occupations carry their own quantitative attribute (exposure).

### Attributes

| Attribute | Type | Range in data | Role in MajorShift |
|---|---|---|---|
| `cip4`, `soc` | categorical (identifier, kept as string) | 285 / 463 values | join keys, never displayed as numbers |
| `field_of_study`, `occupation` | categorical (name) | – | labels, tooltips |
| `broad_field_short` | categorical, 37 levels (1–38 majors each) | – | field focus, within-field outliers |
| `median_starting_salary` (1-yr pay) | quantitative, USD | $10,084 – $106,754 | PCA/MDS feature, match feature, PCP axis |
| `median_salary_4yr` | quantitative, USD; **8 missing** | $22,986 – $145,296 | PCA/MDS feature, match feature, PCP axis (gap when missing) |
| `ai_exposure` | quantitative, standardized index | −1.20 – 1.42 | PCA/MDS feature, compared in alternatives |
| `ai_exposure_language`, `ai_exposure_image` | quantitative, standardized | −1.17 – 1.86 / −1.80 – 1.82 | PCA/MDS features, PCP axes |
| `n_occupations` (breadth) | quantitative, count | 1 – 36 (skewed) | PCA/MDS feature, match feature, PCP axis (log) |
| `n_institutions` | quantitative, count | 1 – 1,216 (skewed; 27 majors have 1) | coverage encoding (hollow marks), alternatives filter, PCP axis (log) |
| `n_graduates` | quantitative, count | 16 – 429,074 | tooltip |
| occupation `ai_exposure` | quantitative, standardized | −2.67 – 1.53 | occupation view, threshold share |

### Derived attributes

| Derived | Definition |
|---|---|
| min / max / range of occupation exposure | over the major's linked occupations |
| share above threshold | (# linked occupations with exposure > *t*) / (# scored linked occupations), recomputed for all majors when *t* changes |
| match distance | Euclidean distance on z-scored matching features ÷ √(number of features) |
| within-field distinctiveness | RMS distance of a major's z-scored feature vector from its field mean, with the largest contributing feature |
| composite distance (MDS) | (1 − w) · RMS numeric difference + w · Jaccard distance between occupation sets |

### Preprocessing and checks

`cip4` is unique; every `cip4` in the crosswalk exists in the major table; (`cip4`, `soc`) pairs are unique; `n_occupations` equals the number of crosswalk rows for every major (all checked in `scripts/evaluate.mjs`). Missing 4-year earnings are mean-imputed **only** inside PCA/MDS/outlier computations and shown as gaps everywhere else. We do not join by names because names differ slightly between tables.

## Tasks

Using Munzner's action–target vocabulary:

| ID | Task (abstract) | Domain question |
|---|---|---|
| T1 | **Explore / summarize** the distribution and similarity structure of majors | Q1 |
| T2 | **Locate** a known major and **identify** its neighbours | Q1, Q3 |
| T3 | **Identify outliers** within a group (field) and the attribute responsible | Q1 |
| T4 | **Browse** a major's linked occupations and **compare** their exposure with a threshold | Q2 |
| T5 | **Lookup** which other majors share an occupation | Q2 |
| T6 | **Derive and compare** alternatives that match on earnings/breadth, then compare exposure | Q3 |
| T7 | **Filter** by attribute ranges and **summarize** the resulting group | Q1, Q3 |
| T8 | **Verify** the reliability (coverage) of any value before using it | Q1–Q3 |

## Analysis path

The path below is the one we follow in the usage scenario (`report/` and the demo). A = advisor, S = student.

| # | Who | Input (data / knowledge) | Task | Result |
|---|---|---|---|---|
| 1 | A | All 285 majors, PCA map with feature directions | T1: what do the two map axes mean? | PC1 (49%) follows overall, language and minimum-occupation exposure; PC2 (23%) follows 1- and 4-year pay. **Earnings and exposure are nearly independent** (Spearman ρ = −0.02), so pay does not "protect" from exposure, and a lower-exposure major does not imply lower pay. |
| 2 | A | Biplot arrows for language and image exposure | T1 | The two exposure sub-indices point to opposite sides of the earnings axis: language exposure decreases with pay (ρ = −0.21), image exposure increases with it (ρ = +0.39). The overall index hides two opposite patterns. |
| 3 | A + S | Student's major: Accounting and Related Services | T2, T3 | Accounting sits on the high-exposure side at mid-to-high pay ($53,737 one year after graduation; 731 reporting institutions). It is typical of its field (#16 of 19 most distinctive in Business). |
| 4 | A + S | Accounting's 13 linked occupations; threshold 1.00 | T4 | All 13 occupations score above 1.00 (range 1.04–1.53). Unlike Business Administration (36 occupations, −0.09 to 1.52), **Accounting offers no low-exposure occupation inside the major**. |
| 5 | A | Alternatives matched on 1-yr pay, 4-yr pay, breadth; 10+ institutions | T6 | Six alternatives, exposure difference −1.39 to −0.10. **Allied Health Diagnostic, Intervention and Treatment Professions** pays $60,597 (1 yr) and $72,381 (4 yr; Accounting $72,480), links 14 occupations, none above 1.00, exposure −1.39 lower, 200 institutions. The closest match in pay and breadth is in a different broad field (Health Professions). |
| 6 | A | Same search with *any* coverage | T8 | The list does not change: the result is robust to coverage. (Counter-example: for Computer Science the top unrestricted match has 1 institution and 46 graduates; requiring 3+ institutions replaces it with Petroleum Engineering.) |
| 7 | A | PCP brushes: 1-yr pay ≥ $50k and exposure < 0 | T7, T8 | 13 majors (median pay $64,851, median exposure −0.36), mainly Engineering Tech, Health Professions and Mechanic & Repair Tech. Their median coverage is 7 institutions vs 22 overall: **well-paid low-exposure majors exist but are rarer and less well measured**. Allied Health (200) and Clinical Laboratory Science (98) are the well-covered ones. |
| 8 | S | Allied Health's occupation list | T4, T5 | The student clicks *Diagnostic Medical Sonographers* (−0.26): no other major links to it, so this path is specific to this major. The student leaves with two majors and a few named occupations to research. |

## Rejected alternatives

- **Weighting occupations by employment.** Rejected: the crosswalk has no counts of graduates per occupation; weighting by national employment would invent a relationship the data does not support.
- **Dropping majors with missing 4-year earnings.** Rejected: it would remove 8 majors users may be looking for; we impute only inside the projection and show gaps elsewhere.
- **Treating `ai_exposure_percentile` as a feature.** Rejected: it is a monotone transform of `ai_exposure` and would double its weight.
