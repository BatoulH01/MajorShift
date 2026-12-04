# 02 · Data and task abstraction

## Dataset

Source: [TidyTuesday, 20 October 2026](https://rfordatascience.github.io/tidytuesday/data/2026/2026-10-20/readme.html), which combines U.S. College Scorecard earnings, the NCES/BLS CIP–SOC crosswalk and an occupational AI-exposure index (Felten et al.). Two tables, both copied unchanged into `src/web/data/`. The readme does not state a licence for the combined dataset; we use it for coursework only and cite the source.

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
| `median_starting_salary` (1-yr pay) | quantitative, USD; unweighted median of institution-level medians | $10,084 – $106,754 | PCA/MDS feature (default), match feature, PCP axis |
| `median_salary_4yr` | quantitative, USD; same pooling; **8 missing** | $22,986 – $145,296 | optional PCA/MDS feature (ρ = 0.90 with 1-yr pay), match feature, PCP axis (gap when missing) |
| `ai_exposure` | quantitative, standardized index | −1.20 – 1.42 | PCA/MDS feature, compared in alternatives |
| `ai_exposure_language`, `ai_exposure_image` | quantitative, standardized | −1.17 – 1.86 / −1.80 – 1.82 | PCA/MDS features, PCP axes |
| `n_occupations` (breadth) | quantitative, count | 1 – 36 (skewed) | PCA/MDS feature, match feature, PCP axis (log) |
| `n_institutions` | quantitative, count of institutions reporting **1-year** earnings | 1 – 1,216 (skewed; 27 majors have 1) | coverage encoding (hollow marks), alternatives filter, PCP axis (log) |
| `n_graduates` | quantitative, graduates with measured 1-year earnings | 16 – 429,074 | tooltip |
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

`cip4` is unique; every `cip4` in the crosswalk exists in the major table; (`cip4`, `soc`) pairs are unique; `n_occupations` equals the number of crosswalk rows for every major (all checked in `scripts/evaluate.mjs`). Missing 4-year earnings are mean-imputed **only** inside PCA/MDS/outlier computations and shown as gaps everywhere else. We do not join by names because names differ slightly between tables. We also verified that each major's `ai_exposure` equals the mean of its occupations' scores (maximum difference 0.001, rounding).

**Why coverage is measured with `n_institutions` and not `n_graduates`.** The earnings figure is a median *of institution medians*, so its stability depends on how many institutions contribute, not on how many graduates they have: one large institution yields a single median. `n_institutions` is therefore the coverage measure used for hollow marks (< 3) and for the alternatives filter; `n_graduates` stays in the tooltip as context. The cut-off of 3 is a design choice (a median of one or two values is not robust), not a rule from the data source.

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
| 1 | A | All 285 majors, PCA map (6 default features) with feature directions | T1: what do the two map axes mean? | Each component is a linear combination of all features; the arrows show which dominate. PC1 (50%) is dominated by overall exposure (loading 0.93), language exposure (0.86) and, negatively, the range of occupation exposure (−0.79); PC2 (20%) by 1-year pay (0.94) and image exposure (0.45). **Earnings and overall exposure show almost no monotonic association** (Spearman ρ = −0.02): pay does not "protect" from exposure, and lower exposure does not imply lower pay. |
| 2 | A | Biplot arrows for language and image exposure | T1 | The two exposure sub-indices point to opposite sides of the earnings axis: language exposure decreases with pay (ρ = −0.21), image exposure increases with it (ρ = +0.39). The overall index hides two opposite patterns. |
| 3 | A + S | Student's major: Accounting and Related Services | T2, T3 | Accounting sits on the high-exposure side at mid-to-high pay ($53,737 one year after graduation; 731 reporting institutions). It is typical of its field (#15 of 19 by distinctiveness in Business). |
| 4 | A + S | Accounting's 13 linked occupations; threshold 1.00 | T4 | All 13 occupations score above 1.00 (range 1.04–1.53). Unlike Business Administration (36 occupations, −0.09 to 1.52), **Accounting offers no low-exposure occupation inside the major**. |
| 5 | A | Alternatives matched on 1-yr pay, 4-yr pay, breadth; 10+ institutions | T6 | All six alternatives have lower exposure (−1.39 to −0.10). The closest are Pharmacy (d = 0.20, −0.28) and Human Resources (0.22, −0.10). **Allied Health Diagnostic, Intervention and Treatment Professions** is the 3rd closest (d = 0.26) but has by far the largest reduction in exposure (−1.39): it pays $60,597 (1 yr) and $72,381 (4 yr; Accounting $72,480), links 14 occupations, none above 1.00, and is reported by 200 institutions. It belongs to a different broad field (Health Professions) and shares no occupation with Accounting. |
| 6 | A | Same search with *any* coverage | T8 | The list does not change: the result is robust to coverage. (Counter-example: for Computer Science the top unrestricted match has 1 institution and 46 graduates; requiring 3+ institutions replaces it with Petroleum Engineering.) |
| 7 | A | PCP brushes: 1-yr pay ≥ $50k and exposure < 0 | T7, T8 | The summary under the PCP reports 13 majors (median pay $64,851, median exposure −0.36), mainly Engineering Tech, Health Professions and Mechanic & Repair Tech, with median coverage 7 institutions vs 22 overall: **well-paid low-exposure majors exist but are rarer and less well measured**. Allied Health (200) and Clinical Laboratory Science (98) are the well-covered ones. |
| 8 | S | Allied Health's occupation list | T4, T5 | The student clicks *Diagnostic Medical Sonographers* (−0.26): only Allied Health itself gets the aqua "linked" ring, so no other major leads to this occupation. The student leaves with two majors and a few named occupations to research. |

## Rejected alternatives

- **Weighting occupations by employment.** Rejected: the crosswalk has no counts of graduates per occupation; weighting by national employment would invent a relationship the data does not support.
- **Dropping majors with missing 4-year earnings.** Rejected: it would remove 8 majors users may be looking for; we impute only inside the projection and show gaps elsewhere.
- **Weighting the crosswalk.** Each linked occupation counts equally, because the data say which occupations a major *can* lead to, not how many graduates enter each.
- **Treating `ai_exposure_percentile` as a feature.** Rejected: it is a monotone transform of `ai_exposure` and would double its weight.
