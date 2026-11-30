# Design and interaction

The interface puts the major map and parallel coordinates together, followed by the occupation details and comparable alternatives. The map supports overview and neighborhood lookup. The parallel axes reveal the values behind a point, with gaps for missing four-year earnings. Position encodes the numeric values, and a shared legend distinguishes the active major, comparable majors, and shared occupations.

Point or line selection sets the same major anchor and triggers nearest-neighbor search. Selecting a linked occupation highlights its majors in both charts. The threshold slider updates the occupation count, comparison axis and alternative rows. The academic field and coverage controls reduce clutter, while an already selected major remains visible for context. Candidate coverage appears directly in the list.

The projection control implements Sacha et al.’s type selection through PCA and MDS. Major and occupation highlighting implement data selection and emphasis. The earnings–exposure view provides a familiar baseline.

We rejected a separate chart for each earnings and exposure measure because it would split the comparison across too many views. A single scatterplot remains useful for interpreting two familiar variables, while PCA better preserves neighborhoods under the tested distance.

Evaluation uses an automated browser walkthrough and the reproducible benchmark. A participant study is pending. Ask a participant to identify the closest lower-exposure alternative, verify its coverage, and explain why the exposure difference does not quantify job loss. Record completion, errors and feedback.
