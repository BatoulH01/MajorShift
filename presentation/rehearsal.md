# Exam rehearsal — live demo script (about 8 minutes of the 20)

Start the server (`python -m http.server 8000 --bind 127.0.0.1 --directory src/web`), open the page at a readable zoom, press **Reset all**.

1. **Overview (map + arrows).** "Right = more AI exposure, up = higher pay. The two arrows are almost perpendicular: earnings and exposure are independent (ρ = −0.02)." Point at Language vs Image arrows on opposite sides of the pay axis.
2. **Select Accounting** (Find a major). Status, orange point, profile line. Field context line: #16 of 19 in Business.
3. **Occupation view.** 13 occupations, all above 1.00. Drag the threshold line to 1.40 and back: the PCP axis "Above threshold" and the alternatives' bars update (analytics on interaction #2).
4. **Alternatives** with Min. institutions = 10+. Show Allied Health: higher pay, Δ −1.39, 0/14 above, 200 institutions. Point at the dashed links on the map: neighbours in pay/breadth are scattered along the exposure axis.
5. **Click Allied Health** → becomes the anchor. Click *Diagnostic Medical Sonographers*: only this major is aqua.
6. **Coverage.** Select Computer Science, set Min. institutions to Any → first match has 1 institution (⚠, hollow point); set 3+ → list changes.
7. **Brushing.** Clear selection; brush 1-yr pay ≥ ~$50k and exposure < 0 on the PCP → 13 majors, median coverage 7 vs 22.
8. **DR interactions.** Features menu: untick the three occupation-range features → the map recomputes; switch to MDS and move the weight slider; focus field *Health Professions* → labelled outliers.

Questions to be ready for (each member, without AI): how data flows from CSV to the views (`prepareData` → `state` → `render`); how a click in one view updates the others (shared `state`, `selectMajor`, `render`); where PCA/MDS and the analytics run (`analysis.mjs`) and what triggers them; why exposure is excluded from the matching distance; how missing 4-year earnings are handled; why PCA is the default over MDS and t-SNE.
