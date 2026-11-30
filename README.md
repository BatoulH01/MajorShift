# MajorShift

Explore U.S. college majors, graduate earnings, and AI occupational exposure. The local prototype uses the two CSVs from [TidyTuesday, October 20, 2026](https://rfordatascience.github.io/tidytuesday/data/2026/2026-10-20/readme.html).

## Run locally

From the project folder, run the following with Python 3, then open http://127.0.0.1:8000/ in a browser.

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory src/web
```

Select a point on the major map or a line in the parallel-coordinates view. The occupation view and alternatives update together. Selecting an occupation highlights majors linked to it in both charts. Changing the exposure threshold updates the shares in the comparison and alternatives. Use the Map axes control to compare PCA with the earnings–exposure scatterplot.

## Prototype decisions

- PCA standardizes nine numeric features and mean-imputes missing values before projection. Eight majors lack four-year earnings. Their comparison lines show gaps at that axis.
- Nearest-neighbor distance uses standardized one- and four-year earnings and occupation count. For an anchor without four-year earnings, it uses one-year earnings and count. Candidates must have every earnings value used for that anchor. Exposure differences are shown alongside the ranking.
- An occupation counts above the threshold when its score is strictly greater than the threshold. The denominator is the number of scored linked occupations.
- PCA is the default. MDS and the earnings–exposure scatterplot are available in the map selector. Run `node scripts/evaluate.mjs` to reproduce projection, timing, and data checks.
- Use the minimum-institutions filter to restrict alternatives. The active major remains available as the anchor.

Expected exam session is to be confirmed in the course repository.
