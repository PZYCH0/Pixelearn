# Makes tests/fixtures/features.pptx. Needs: pip install python-pptx pillow
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR, MSO_AUTO_SIZE
from pptx.enum.dml import MSO_THEME_COLOR
from pptx.oxml.ns import qn
import copy, io, os
from PIL import Image, ImageDraw
from lxml import etree
HERE = os.path.dirname(os.path.abspath(__file__))
# a picture made here, so the deck holds nobody else's work
img = Image.new('RGB', (600, 600), '#ffd9b0'); ImageDraw.Draw(img).ellipse((90, 90, 510, 510), fill='#0072B2')
PIC = io.BytesIO(); img.save(PIC, 'PNG'); PIC.seek(0)
prs = Presentation()  # default Office template, 4:3, real placeholders
# 1 title slide (placeholders only)
s = prs.slides.add_slide(prs.slide_layouts[0])
s.shapes.title.text = "Feature test deck"
s.placeholders[1].text = "Placeholders, theme colours and fonts"
# 2 bullets
s = prs.slides.add_slide(prs.slide_layouts[1])
s.shapes.title.text = "Bullets and levels"
tf = s.placeholders[1].text_frame
tf.text = "First level bullet"
for lvl, t in [(1, "Second level"), (2, "Third level"), (0, "Back to first"), (1, "Mixed ")]:
    p = tf.add_paragraph(); p.text = t; p.level = lvl
r = p.add_run(); r.text = "bold"; r.font.bold = True
r = p.add_run(); r.text = " italic"; r.font.italic = True
r = p.add_run(); r.text = " red"; r.font.color.rgb = RGBColor(0xC0, 0, 0)
r = p.add_run(); r.text = " link"; r.hyperlink.address = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
# 3 shapes with default styles
s = prs.slides.add_slide(prs.slide_layouts[5])
s.shapes.title.text = "Shapes"
kinds = [MSO_SHAPE.OVAL, MSO_SHAPE.ISOSCELES_TRIANGLE, MSO_SHAPE.RIGHT_ARROW, MSO_SHAPE.STAR_5_POINT, MSO_SHAPE.HEART,
         MSO_SHAPE.CHEVRON, MSO_SHAPE.ROUNDED_RECTANGULAR_CALLOUT, MSO_SHAPE.DONUT, MSO_SHAPE.HEXAGON, MSO_SHAPE.ROUNDED_RECTANGLE]
for i, k in enumerate(kinds):
    sh = s.shapes.add_shape(k, Inches(0.4 + (i % 5) * 1.9), Inches(2 + (i // 5) * 2.2), Inches(1.6), Inches(1.4))
    sh.text = str(i + 1)
s.shapes[3].rotation = 20
g = s.shapes[4]; g.fill.gradient(); g.fill.gradient_angle = 45
g.fill.gradient_stops[0].color.theme_color = MSO_THEME_COLOR.ACCENT_2
g.fill.gradient_stops[1].color.theme_color = MSO_THEME_COLOR.ACCENT_4
s.shapes[5].fill.solid(); s.shapes[5].fill.fore_color.theme_color = MSO_THEME_COLOR.ACCENT_6
s.shapes[5].fill.fore_color.brightness = 0.4
# 4 table
s = prs.slides.add_slide(prs.slide_layouts[5])
s.shapes.title.text = "Table"
t = s.shapes.add_table(4, 3, Inches(0.7), Inches(2), Inches(8.6), Inches(3)).table
for r in range(4):
    for c in range(3):
        t.cell(r, c).text = ["Team", "Points", "Rank"][c] if r == 0 else f"R{r}C{c}"
# 5 group, connector, picture, numbered list
s = prs.slides.add_slide(prs.slide_layouts[6])
grp = s.shapes.add_group_shape()
a = grp.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.5), Inches(0.5), Inches(2), Inches(1)); a.text = "in group A"
b = grp.shapes.add_shape(MSO_SHAPE.OVAL, Inches(3), Inches(0.5), Inches(2), Inches(1)); b.text = "in group B"
c = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(1), Inches(2.5), Inches(5), Inches(3.5))
c.line.width = Pt(3); c.line.color.rgb = RGBColor(0x20, 0x20, 0x80)
ln = c.line._get_or_add_ln(); te = etree.SubElement(ln, qn('a:tailEnd')); te.set('type', 'triangle')
pic = s.shapes.add_picture(PIC, Inches(6), Inches(0.5), Inches(3), Inches(3))
pic.crop_left = 0.2; pic.crop_right = 0.1
tb = s.shapes.add_textbox(Inches(0.5), Inches(4), Inches(5), Inches(2.5))
tf = tb.text_frame; tf.word_wrap = True
for i, t in enumerate(["Listen", "Repeat", "Answer"]):
    p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
    p.text = t
    pPr = p._p.get_or_add_pPr(); pPr.set('marL', '457200'); pPr.set('indent', '-457200')
    an = etree.SubElement(pPr, qn('a:buAutoNum')); an.set('type', 'arabicPeriod')
    p.font.size = Pt(28)
tb2 = s.shapes.add_textbox(Inches(6), Inches(4), Inches(3.5), Inches(1))
tb2.text_frame.text = "Superscript: x"; r = tb2.text_frame.paragraphs[0].add_run(); r.text = "2"
r._r.get_or_add_rPr().set('baseline', '30000')
# 6 gradient background + shrink-on-overflow
s = prs.slides.add_slide(prs.slide_layouts[1])
s.shapes.title.text = "Too much text shrinks"
bg = s.background.fill; bg.gradient(); bg.gradient_angle = 90
bg.gradient_stops[0].color.rgb = RGBColor(0xFF, 0xF4, 0xD6); bg.gradient_stops[1].color.rgb = RGBColor(0xD6, 0xEC, 0xFF)
tf = s.placeholders[1].text_frame
tf.text = "One"
for t in ["Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven"]:
    tf.add_paragraph().text = t
bp = tf._txBody.find(qn('a:bodyPr'))
for ch in list(bp): bp.remove(ch)
etree.SubElement(bp, qn('a:normAutofit'))
prs.save(os.path.join(HERE, '..', 'fixtures', 'features.pptx'))
print('ok')
