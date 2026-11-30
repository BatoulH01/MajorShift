# MajorShift

MajorShift is a visual analytics system for exploring U.S. bachelor’s degree majors, graduate earnings, and AI occupational exposure.

## Domain and intended users

University career advisors help students choose or change majors. Students considering alternatives need to see how earnings and occupational options vary across fields. MajorShift will support that conversation by helping users answer three questions.

1. Which majors have similar earnings and exposure profiles, and which stand out within their academic fields?
2. How much does exposure vary among occupations linked to a major, and which linked occupations have the highest exposure?
3. Which alternative majors offer comparable earnings and occupational breadth with lower or higher exposure?

## Data

The [October 20, 2026 TidyTuesday dataset](https://rfordatascience.github.io/tidytuesday/data/2026/2026-10-20/readme.html) combines U.S. College Scorecard earnings, an NCES/BLS major-to-occupation crosswalk, and the AI Occupational Exposure index. The major file covers 285 majors and includes earnings one and four years after graduation, institutional and graduate coverage, and overall, language, and image exposure measures. The occupation file links majors to occupations by `cip4` and identifies occupations by `soc`. The major-level index averages exposure across mapped occupations. Exposure reflects overlap with AI capabilities. The crosswalk does not establish how often graduates enter those occupations or predict job loss.

## Design and analytics

A major map will use dimensionality reduction to show similar majors and help users investigate outliers. We will compare PCA on standardized features, including occupation exposure spread and breadth, with MDS that also incorporates shared occupations. A parallel-coordinates view will show the underlying measures for selected majors. An occupation drill-down will show the linked occupations and their exposure values. Selections will propagate between the views, and selecting an occupation will highlight the linked majors.

Selecting a major on the map will run a nearest-neighbor search for alternatives based on earnings and occupational breadth. The comparison will show how the alternatives differ in exposure. Adjusting a threshold in the occupation view will recalculate the share of each major’s linked occupations above that threshold. We will show institution and graduate coverage alongside the earnings estimates and compare the major map with an earnings-versus-exposure scatterplot to check that the projection helps users answer the research questions.
