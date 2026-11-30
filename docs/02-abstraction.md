# Data and tasks

The [TidyTuesday data dictionary](https://rfordatascience.github.io/tidytuesday/data/2026/2026-10-20/readme.html) describes 285 major records and a crosswalk with 1,505 links and 463 distinct occupation IDs. CIP identifies majors and SOC identifies occupations. Both are strings. Academic field is categorical. Earnings, institutional and graduate coverage, occupation count, exposure scores, and the threshold share are quantitative. Eight majors have missing four-year earnings.

Analysis path

1. The advisor starts with Computer Science and locates its point. The map identifies the anchor in the context of similar profiles.
2. The advisor inspects the two linked occupations. The exposure values are 1.278 and 1.060. At 1.20, one of two occupations exceeds the cutoff.
3. The advisor compares the ranked alternatives. The closest under unrestricted coverage has one-year earnings of $71,144 versus $70,906 for Computer Science and a score lower by 0.719.
4. The advisor checks the comparison against coverage. That candidate has data from one institution and 46 graduates. A minimum of three institutions removes it while retaining Computer Science as the anchor. Petroleum Engineering becomes the closest candidate, with $68,913 in one-year earnings, 19 reporting institutions and an exposure difference of −0.024.
5. The student reviews the revised alternatives with the advisor and chooses which occupational paths to investigate further.

We rejected joining by names because the source descriptions can differ between tables. We also rejected weighting by employment because the crosswalk does not include graduate placement counts by occupation.
