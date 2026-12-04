# 01 · Domain and intended users

## Users

| User | Role | What they bring | What they need from MajorShift |
|---|---|---|---|
| **Career advisor** (primary) | Runs a one-to-one advising session at a U.S. university career office | A student's current or intended major; basic knowledge of salary data | Explain how a major compares with alternatives, show *which occupations* drive its AI exposure, and justify every suggested alternative with evidence the student can check |
| **Student** (secondary) | Choosing or reconsidering a bachelor's major | Interests, a candidate major, worries about AI and jobs | See majors with similar earnings and breadth, understand whether a lower-exposure path exists, and explore on their own after the meeting |

## Problem

Public tools present majors as ranked lists ("highest paid majors", "majors safest from AI"). These lists hide three things that matter in an advising conversation:

1. **The average hides the spread.** A major's AI-exposure index is the mean over the occupations it can lead to. A major whose occupations range from very low to very high exposure gets the same index as one whose occupations are all average.
2. **Earnings and exposure are separate questions.** A student asking "is there something that pays like Accounting but is less exposed?" needs both dimensions at once, plus the number of occupations the major opens.
3. **Not all numbers are equally reliable.** Median earnings for majors reported by one or two institutions can be very noisy, yet a ranked list presents them like any other value.

## Domain questions (from the approved proposal)

- **Q1** Which majors have similar earnings and exposure profiles, and which stand out within their academic field?
- **Q2** How much does exposure vary among the occupations linked to a major, and which linked occupations have the highest exposure?
- **Q3** Which alternative majors offer comparable earnings and occupational breadth with lower or higher exposure?

## Assumptions and where they come from

| Assumption | Source | How we handle the risk |
|---|---|---|
| Advisors already think in terms of "comparable alternatives" rather than a single best major | Our proposal; common practice in career guidance described by career-visualization work such as CareerVis and JobViz (see report, Related work) | The alternatives view always starts from an anchor major chosen by the user |
| Users are not familiar with a standardized AI-exposure index | Our reading of the TidyTuesday documentation: the index is a z-score–like value with no natural unit | Every view states "higher = more overlap with AI capabilities"; the occupation view shows the full distribution of all 463 occupations as context |
| Exposure must not be read as "risk of losing the job" | Felten et al. (2021) define exposure as overlap between AI applications and occupational abilities; the dataset readme adds that high exposure does not necessarily mean automation, since AI can assist rather than replace the work | A permanent note under the views (exposure ≠ job loss, and it does not distinguish automation from augmentation); the alternatives view never ranks by exposure, it only *shows* the difference |
| The crosswalk lists *possible* occupations, not where graduates actually go | NCES/BLS crosswalk documentation | Occupations are unweighted; we never compute "expected exposure of a graduate" |
| Earnings from few institutions are less reliable | College Scorecard reporting rules (medians suppressed or noisy for small cohorts) | Low-coverage majors (fewer than 3 institutions) are drawn hollow; alternatives can be filtered by a minimum number of institutions |

We did not have access to a real career advisor. The assumptions above are therefore **explicit and unverified**; the informal test protocol in `03-design.md` lists what we would ask a real advisor.

## Rejected alternatives

- **"AI job-risk" leaderboard.** Rejected: the index measures overlap with AI capabilities, not displacement, and a single ranking hides Q2 and Q3.
- **Earnings-only explorer.** Rejected: it ignores occupational breadth, exposure and coverage, which are exactly what our users cannot see in existing tools.
- **Student-only self-service tool.** Rejected as the primary target: the data needs interpretation (coverage, crosswalk semantics), so we design for an advisor-led conversation that a student can continue alone.
