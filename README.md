# MajorShift

Visual analytics for U.S. bachelor’s majors, graduate earnings and AI occupational exposure. MajorShift helps a **career advisor** and a **student** find majors with comparable earnings and occupational breadth, see which occupations drive a major’s AI exposure, and check how reliable each number is.

![MajorShift](docs/img/fig1-overview.png)

**Group:** _add names, matricola and GitHub usernames_ · **Expected exam session:** _to be confirmed_

## Run locally

No build step and no dependencies. From the project folder:

```bash
python -m http.server 8000 --bind 127.0.0.1 --directory src/web
```

Open <http://127.0.0.1:8000/>. To reproduce the checks, numbers and timings used in the documents:

```bash
node scripts/evaluate.mjs        # data checks + every number used in docs and report
node scripts/test-analysis.mjs   # unit tests of the analytics (no dependencies)
```

The browser test needs Playwright once (`npm install playwright && npx playwright install chromium`):

```bash
node scripts/ui-test.mjs         # 11 checks: brushing, linked selection, threshold, alternatives, reset
```

## The four coordinated views

1. **Major map** — PCA (default), classical MDS or the earnings × exposure baseline. Arrows show what each PCA direction means. Click to select a major, drag on empty space to brush a group, choose which features enter the projection (6 by default), tune the MDS shared-occupation weight.
2. **Major profiles** — parallel coordinates of pay, exposure, breadth, coverage and the share of occupations above the threshold. Drag along any axis to filter.
3. **Occupation exposure** — the selected major’s occupations against the distribution of all 463 occupations. Drag the orange threshold line; click an occupation to highlight every major linked to it.
4. **Comparable majors** — nearest neighbours in earnings and breadth, with exposure difference, share above threshold and coverage. Choose any / lower / higher exposure and a minimum number of institutions.

All selections and brushes propagate in both directions. Hollow points = fewer than 3 reporting institutions. An aqua ring/halo marks majors linked to the occupation chosen in view 3.

## Repository

| Path | Content |
|---|---|
| `src/web/` | the system (`index.html`, `style.css`, `app.mjs` = views and interaction, `analysis.mjs` = data preparation, DR and analytics, `data/` = TidyTuesday CSVs) |
| `scripts/` | `evaluate.mjs` (checks, statistics, benchmark, timings), `test-analysis.mjs` (unit tests), `ui-test.mjs` (browser tests) |
| `docs/00-proposal.md` … `04-algorithms.md` | Munzner nested-model documents |
| `docs/img/` | screenshots used in docs and report |
| `report/` | report (LaTeX source and PDF) |
| `presentation/` | demo script (`rehearsal.md`); slides to be added |

Data: [TidyTuesday, 20 October 2026](https://rfordatascience.github.io/tidytuesday/data/2026/2026-10-20/readme.html). Exposure measures overlap with AI capabilities, not job loss; the crosswalk lists possible occupations, not graduate destinations.
