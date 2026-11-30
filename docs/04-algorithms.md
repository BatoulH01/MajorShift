# Algorithms

## Projection

The prototype projects majors onto the first two principal components of nine standardized features. These cover one- and four-year earnings, overall, language and image exposure, occupation count, and the minimum, maximum and range of occupation exposure. Missing numeric values are replaced with their column mean for projection. The comparison view displays missing earnings as gaps.

The first two PCA components explain 48.5% and 22.8% of standardized feature variance. Classical MDS double-centers the squared composite distance and embeds the two leading positive components. The distance weights root-mean-square standardized feature difference at 70% and occupation-set Jaccard distance at 30%. Pure occupation distance was rejected because pairs with no overlap all receive the same distance.

Mean recall@10 against the composite-distance neighbors was 34.0% for the standardized earnings–exposure baseline, 41.0% for PCA, and 41.2% for MDS. The target distance includes the overlap term used by MDS, so this is a consistency check and does not measure advising effectiveness. PCA remains the default. MDS is available for comparison.

## Interaction-triggered calculations

Selecting a major runs a nearest-neighbor search over earnings and occupation breadth. It returns six candidates ordered by standardized Euclidean distance. Signed exposure differences help users inspect the alternatives independently of the distance. Selecting a major without four-year earnings runs the same calculation with its available earnings and occupation count. Including exposure in the distance would favor candidates with similar exposure and undermine the comparison task.

Changing the threshold recomputes the number and share of scored occupations above it. The comparison view shows the share, and recommendation rows show the numerator and denominator. Perfectly equal scores stay below the strict cutoff.

Run `node scripts/evaluate.mjs` to reproduce the checks. One run on the local Windows machine with Node 24 measured median compute times of 1.81 ms for PCA, 252.75 ms for MDS including distance construction, 0.13 ms for a Computer Science nearest-neighbor query, and 0.07 ms for recomputing threshold shares across all majors. The timings exclude SVG rendering and are machine-dependent.
