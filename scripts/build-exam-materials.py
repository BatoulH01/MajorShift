"""Build the report and local exam slides with ReportLab."""
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfgen import canvas
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer

ROOT = Path(__file__).resolve().parents[1]
INK = colors.HexColor("#102e34")
TEAL = colors.HexColor("#00796e")
LIGHT = colors.HexColor("#b4edda")
PAPER = colors.HexColor("#f3f8f7")
STYLES = getSampleStyleSheet()
STYLES.add(ParagraphStyle("Article", fontName="Helvetica", fontSize=11, leading=16, spaceAfter=11, textColor=INK))
STYLES.add(ParagraphStyle("Section", fontName="Helvetica-Bold", fontSize=16, leading=20, spaceBefore=13, spaceAfter=7, textColor=INK))
STYLES.add(ParagraphStyle("ReportTitle", fontName="Helvetica-Bold", fontSize=30, leading=34, spaceAfter=13, textColor=INK))

SOURCE = "https://rfordatascience.github.io/tidytuesday/data/2026/2026-10-20/readme.html"
REFERENCES = [
    ("TidyTuesday (2026). Which College Majors Are Safest From AI (and Do They Pay)?", SOURCE),
    ("Felten, E., Raj, M., &amp; Seamans, R. (2021). Occupational, industry, and geographic exposure to artificial intelligence. Strategic Management Journal, 42, 2195–2217.", "https://doi.org/10.1002/smj.3286"),
    ("Inselberg, A. (1985). The plane with parallel coordinates. The Visual Computer, 1, 69–91.", "https://doi.org/10.1007/BF01898350"),
    ("Sacha, D., et al. (2017). Visual Interaction with Dimensionality Reduction: A Structured Literature Analysis. IEEE Transactions on Visualization and Computer Graphics, 23, 241–250.", "https://bib.dbvis.de/uploadedFiles/sacha2016vast.pdf"),
]


def paragraph(text, style="Article"):
    return Paragraph(text, STYLES[style])


def report_footer(page, document):
    page.setStrokeColor(colors.HexColor("#c5d9d6"))
    page.line(54, 49, A4[0] - 54, 49)
    page.setFillColor(TEAL)
    page.setFont("Helvetica", 9)
    page.drawString(54, 34, "MajorShift  /  Visual Analytics")
    page.drawRightString(A4[0] - 54, 34, str(document.page))


def build_report():
    destination = ROOT / "report" / "MajorShift-report.pdf"
    destination.parent.mkdir(exist_ok=True)
    story = [
        paragraph("MajorShift", "ReportTitle"),
        paragraph("Visual analytics for college majors, earnings, and AI exposure"),
        paragraph("Abstract", "Section"),
        paragraph("MajorShift supports career advising by linking a map of U.S. majors, a multivariate comparison, and occupation-level exposure. It suggests alternatives using comparable earnings and occupational breadth, and exposes the institutional coverage behind a comparison. On 285 majors, two-dimensional PCA retains 41.0% of the ten closest neighbors under the evaluated composite distance, compared with 34.0% for the earnings–exposure baseline. A Computer Science walkthrough demonstrates how a low-coverage alternative can change an advising shortlist."),
        paragraph("1. Introduction", "Section"),
        paragraph("A career advisor and student may enter a meeting with a major in mind and want to explore alternatives. MajorShift lets them inspect which occupations are linked to the major, understand the range of exposure, and compare earnings and coverage without leaving the workflow. The intended interaction is an exploratory conversation. Exposure describes overlap with AI capabilities and does not measure displacement or the chance of entering an occupation."),
        paragraph("2. Related work", "Section"),
        paragraph("Felten et al. [2] link AI applications to occupational abilities. MajorShift connects those measures to majors and makes their occupational composition visible. Inselberg [3] introduced parallel coordinates for multivariate comparison. We use linked highlighting to identify relevant profiles amid overplotting. Sacha et al. [4] describe interaction scenarios for dimensionality reduction. MajorShift implements type selection and data selection and emphasis."),
        paragraph("3. Data and tasks", "Section"),
        paragraph("TidyTuesday [1] combines College Scorecard earnings, a CIP–SOC crosswalk and occupational AI exposure. We use 285 major records, 1,505 links and 463 distinct occupations. CIP and SOC identifiers remain strings. Eight majors lack four-year earnings. We checked key uniqueness and reconciled crosswalk counts with the major file."),
        paragraph("The advisor identifies an anchor, inspects its linked occupations, compares nearby alternatives and checks institutional coverage. The student uses the shortlist to identify paths for further investigation. Crosswalk links are unweighted because occupation-specific placement counts are unavailable."),
        PageBreak(),
        paragraph("4. System", "Section"),
        paragraph("The major map uses PCA on nine standardized earnings, exposure and occupation-summary features. Projection replaces missing values with column means. The first two components explain 71.3% of standardized feature variance. Parallel coordinates expose the underlying measures and use breaks in a line for missing earnings. The occupation panel lists scores and links its selection back into both charts."),
        paragraph("Selecting a point or line calculates six nearest neighbors using Euclidean distance on standardized one- and four-year earnings and occupation count. For anchors without four-year earnings the search omits that dimension. Signed exposure differences are shown beside each candidate. The threshold slider recalculates the share of scored occupations strictly above the cutoff. The user can also constrain alternatives by their number of reporting institutions."),
        paragraph("5. Evaluation and usage scenario", "Section"),
        paragraph("We compared PCA, classical MDS and a standardized earnings–exposure scatterplot. The reference distance blends standardized numeric difference (70%) and Jaccard occupation distance (30%). Mean recall@10 was 41.0%, 41.2% and 34.0%, respectively. The reference includes information used directly by MDS. It evaluates distance preservation rather than decision quality. Local Node 24 medians were 1.81 ms for PCA, 252.75 ms for MDS including distance construction, 0.13 ms for one neighbor query, and 0.07 ms for a full threshold recalculation. These exclude chart rendering. We kept PCA as the default given the small recall difference and faster computation."),
        paragraph("In the advising walkthrough, Computer Science has one-year earnings of $70,906 and an exposure score of 1.169. Its two crosswalk occupations score 1.060 and 1.278. At a threshold of 1.20, one of two exceeds the cutoff. The closest unrestricted alternative, Science Technologies/Technicians, General, has one-year earnings of $71,144 and exposure lower by 0.719. Its earnings represent one institution and 46 graduates. A three-institution minimum makes Petroleum Engineering the closest alternative. It has one-year earnings of $68,913, 19 reporting institutions and an exposure difference of −0.024."),
        paragraph("6. Discussion and conclusion", "Section"),
        paragraph("The system exposes the trade-offs behind a shortlist, including pay, occupational breadth and reporting coverage. The results are descriptive. Institutional coverage varies and a crosswalk link does not indicate how commonly graduates follow that path. The validation includes dataset checks, projection benchmarks and a browser walkthrough. A real advisor session is still needed to test interpretation and decision usefulness."),
        PageBreak(),
        paragraph("References", "ReportTitle"),
        *[paragraph(f'{index}. {description} <link href="{url}" color="#00796e">Source</link>')
          for index, (description, url) in enumerate(REFERENCES, 1)],
    ]
    document = SimpleDocTemplate(str(destination), pagesize=A4, rightMargin=54, leftMargin=54,
                                 topMargin=48, bottomMargin=63, title="MajorShift - Scientific report")
    document.build(story, onFirstPage=report_footer, onLaterPages=report_footer)


SLIDES = [
    ("MajorShift", "College majors, graduate earnings and AI exposure",
     ["Visual Analytics", "An exploratory system for university career advising"]),
    ("The advising decision", "A student wants alternatives to an initial major.",
     ["Find majors with comparable earnings and occupational breadth.", "Inspect differences in exposure and the coverage behind earnings.", "Leave with paths to investigate further."]),
    ("Data and interpretation", "285 majors  /  1,505 links  /  463 occupations",
     ["College Scorecard supplies earnings and coverage.", "CIP and SOC connect majors to occupations in the crosswalk.", "The exposure index measures overlap with AI capabilities."]),
    ("Three coordinated views", "Map, comparison, and occupation drill-down",
     ["Select a point or line to anchor the analysis.", "Inspect the source measures in parallel coordinates.", "Select an occupation to highlight related majors across both charts."]),
    ("Projection evaluation", "PCA retained 41.0% of the reference neighbors.",
     ["Earnings–exposure baseline: 34.0% recall@10.", "Classical MDS: 41.2% recall@10.", "PCA remains the default and MDS is available in the map selector."]),
    ("Live demo", "Computer Science",
     ["Select the major and inspect its two linked occupations.", "Set the exposure threshold to 1.20. One of the two occupations is above it.", "Find the closest unrestricted alternative, then set a three-institution minimum."]),
    ("What the scenario reveals", "The closest alternative changes with coverage.",
     ["Science Technologies/Technicians, General earns $71,144 at one year, versus $70,906.", "Its exposure score is lower by 0.719.", "One reporting institution and 46 graduates limit the comparison."]),
    ("Limits and discussion", "Use the shortlist to guide further investigation.",
     ["Crosswalk links summarize possible paths.", "Projection and interaction timings measure computation only.", "A session with a real advisor remains the next evaluation step."]),
]


def build_slides():
    destination = ROOT / "presentation" / "MajorShift-exam.pdf"
    destination.parent.mkdir(exist_ok=True)
    width, height = 960, 540
    deck = canvas.Canvas(str(destination), pagesize=(width, height))
    deck.setTitle("MajorShift - Exam presentation")
    for index, (title, lead, details) in enumerate(SLIDES, 1):
        cover = index == 1
        deck.setFillColor(INK if cover else PAPER)
        deck.rect(0, 0, width, height, fill=1, stroke=0)
        deck.setFillColor(LIGHT if cover else TEAL)
        deck.rect(64, 446, 44, 6, fill=1, stroke=0)
        for text, y, size, font, color in [
            (title, 357, 72 if cover else 45, "Helvetica-Bold", colors.white if cover else INK),
            (lead, 291, 30 if cover else 26, "Helvetica", LIGHT if cover else TEAL),
        ]:
            style = ParagraphStyle("Slide", fontName=font, fontSize=size, leading=size * 1.16, textColor=color)
            block = Paragraph(text, style)
            _, block_height = block.wrap(830, 120)
            block.drawOn(deck, 64, y + size - block_height)
        y = 222
        for detail in details:
            style = ParagraphStyle("Detail", fontName="Helvetica", fontSize=22, leading=29,
                                   textColor=colors.white if cover else INK)
            block = Paragraph(detail, style)
            _, block_height = block.wrap(800, 100)
            block.drawOn(deck, 64, y - block_height)
            y -= block_height + 16
        deck.setFillColor(LIGHT if cover else TEAL)
        deck.setFont("Helvetica", 13)
        deck.drawRightString(893, 34, f"{index:02d} / {len(SLIDES):02d}")
        deck.showPage()
    deck.save()


if __name__ == "__main__":
    build_report()
    build_slides()
