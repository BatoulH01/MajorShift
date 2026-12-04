# Exam rehearsal — live demo script (about 8 minutes of the 20)

Start the server (`python -m http.server 8000 --bind 127.0.0.1 --directory src/web`), open the page at a readable zoom, press **Reset all**.

1. **Overview (map + arrows).** "Right = occupations uniformly more exposed to AI (exposure, language; narrow range), up = higher 1-year pay." Earnings and overall exposure show almost no monotonic association (Spearman ρ = −0.02). Point at the Language and Image arrows on opposite sides of the pay direction (ρ = −0.21 and +0.39 with pay).
2. **Select Accounting** (Find a major). Orange point, orange profile line. Field context line: #15 of 19 in Business, so it is typical of its field.
3. **Occupation view.** 13 occupations, all above 1.00 (1.04–1.53); the "vs avg" column shows which pull the average up (Financial Examiners +0.18). Drag the orange handle to 1.40 and back: the PCP axis "Above threshold" and the bars in view 4 update (analytics on interaction).
4. **Alternatives**, Min. institutions = 10+. All six have lower exposure. Pharmacy (d 0.20) and Human Resources (0.22) are the closest; **Allied Health** is 3rd (d 0.26) but with by far the largest drop (−1.39), higher 1-year pay ($61k vs $54k), the same 4-year pay, 0/14 above 1.00 and 200 institutions — in another field, with no shared occupation. Point at the dashed links on the map: neighbours in pay/breadth sit at different places along the exposure axis.
5. **Click the Allied Health row** → it becomes the selected major. Click *Diagnostic Medical Sonographers* (−0.26): only Allied Health gets the aqua ring — no other major leads to this occupation.
6. **Coverage.** Select Computer Science, set Min. institutions to Any → the first match has 1 institution (⚠, hollow point); set 3+ → it is replaced by Petroleum Engineering.
7. **Brushing.** Reset all; brush 1-yr pay ≥ about $50k and exposure < 0 on the PCP → "13 majors… median coverage 7 institutions (all: 22)".
8. **DR interactions.** Features menu: tick 4-yr pay and lowest/highest occupation exposure → the map recomputes with 9 features; switch to MDS and move the weight slider; focus field *Health Professions* → labelled outliers (SD units across all majors).

Questions to be ready for (each member, without AI):
- how data flows from CSV to the views (`prepareData` → `state` → `render`);
- how a click in one view updates the others (shared `state`, `selectMajor`, `render`);
- where PCA/MDS and the analytics run (`analysis.mjs`) and what triggers them;
- why exposure and shared occupations are excluded from the matching distance;
- why the alternatives relation is not symmetric (top-6 depends on neighbourhood density);
- why 6 PCA features and not 9 (redundant, exposure over-weighted);
- how missing 4-year earnings are handled; why PCA is the default over MDS and t-SNE;
- why coverage uses `n_institutions` (median of institution medians) and not `n_graduates`.
