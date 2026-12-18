# Builds the Queue introduction PDF. Screenshots are the ones captured from the
# running apps in scratchpad/shots.
import os
from reportlab.lib import colors
from reportlab.lib.enums import TA_JUSTIFY, TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer,
                                Table, TableStyle, Image, PageBreak, KeepTogether, NextPageTemplate)

SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots')
OUT = r'C:\Users\hp\queue\docs\Queue-Introduction.pdf'

TEAL = colors.HexColor('#0E6E61')
TEAL_D = colors.HexColor('#0B4F46')
INK = colors.HexColor('#15201F')
MUTE = colors.HexColor('#5B6B68')
RULE = colors.HexColor('#D4DEDB')
WASH = colors.HexColor('#F1F6F4')
RED = colors.HexColor('#C0392B')

ss = getSampleStyleSheet()


def st(name, **kw):
    base = dict(fontName='Helvetica', fontSize=9.6, leading=13.4, textColor=INK, spaceAfter=6)
    base.update(kw)
    return ParagraphStyle(name, **base)


Body = st('Body', alignment=TA_JUSTIFY)
Lead = st('Lead', fontSize=11.1, leading=15.6, textColor=TEAL_D, spaceAfter=10)
H1 = st('H1', fontName='Helvetica-Bold', fontSize=17, leading=21, textColor=TEAL_D, spaceBefore=4, spaceAfter=3)
H2 = st('H2', fontName='Helvetica-Bold', fontSize=11.2, leading=14.4, textColor=INK, spaceBefore=11, spaceAfter=4)
Kicker = st('Kicker', fontName='Helvetica-Bold', fontSize=7.8, leading=10, textColor=TEAL,
            spaceAfter=2, spaceBefore=0)
Cap = st('Cap', fontSize=7.9, leading=10.8, textColor=MUTE, alignment=TA_CENTER, spaceAfter=0)
Bullet = st('Bullet', leftIndent=11, bulletIndent=2, spaceAfter=3.4)
Cell = st('Cell', fontSize=8.6, leading=11.3, spaceAfter=0)
CellB = st('CellB', fontName='Helvetica-Bold', fontSize=8.6, leading=11.3, spaceAfter=0)
CellH = st('CellH', fontName='Helvetica-Bold', fontSize=7.6, leading=10, textColor=colors.white, spaceAfter=0)
Note = st('Note', fontSize=8.6, leading=12.2, textColor=MUTE)

PW, PH = A4
M = 19 * mm


def chrome(canvas, doc):
    canvas.saveState()
    if doc.page > 1:
        canvas.setFont('Helvetica', 7.3)
        canvas.setFillColor(MUTE)
        canvas.drawString(M, PH - M + 6 * mm, 'Queue — an introduction')
        canvas.setStrokeColor(RULE)
        canvas.setLineWidth(0.5)
        canvas.line(M, PH - M + 4.6 * mm, PW - M, PH - M + 4.6 * mm)
        canvas.line(M, M - 4 * mm, PW - M, M - 4 * mm)
        canvas.drawRightString(PW - M, M - 8 * mm, str(doc.page))
        canvas.drawString(M, M - 8 * mm, 'Internal / pre-launch')
    canvas.restoreState()


def cover(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(TEAL_D)
    canvas.rect(0, PH - 118 * mm, PW, 118 * mm, stroke=0, fill=1)
    canvas.setFillColor(colors.white)
    canvas.setFont('Helvetica-Bold', 44)
    canvas.drawString(M, PH - 52 * mm, 'Queue')
    canvas.setFont('Helvetica', 14.5)
    canvas.drawString(M, PH - 64 * mm, 'Booking, queueing, virtual care and emergency')
    canvas.drawString(M, PH - 72 * mm, 'transport for Nigerian health facilities.')
    canvas.setFillColor(colors.HexColor('#7FD8C8'))
    canvas.setFont('Helvetica-Bold', 9)
    canvas.drawString(M, PH - 90 * mm, 'AN INTRODUCTION TO THE PLATFORM AND THE FOUR APPLICATIONS')
    canvas.setFillColor(colors.white)
    canvas.setFont('Helvetica', 9.6)
    canvas.drawString(M, PH - 101 * mm, 'Written for a colleague seeing Queue for the first time')
    canvas.setStrokeColor(RULE)
    canvas.setLineWidth(0.6)
    canvas.line(M, 36 * mm, PW - M, 36 * mm)
    canvas.setFillColor(MUTE)
    canvas.setFont('Helvetica', 8.4)
    canvas.drawString(M, 30 * mm, '14 December 2026  ·  Pre-launch  ·  Screenshots are of the live applications, '
                                  'running on test data')
    canvas.restoreState()


def table(rows, widths, head=True, zebra=True):
    data = []
    for i, r in enumerate(rows):
        style = CellH if (head and i == 0) else Cell
        data.append([Paragraph(str(c), style) for c in r])
    t = Table(data, colWidths=widths, repeatRows=1 if head else 0)
    cmds = [
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('TOPPADDING', (0, 0), (-1, -1), 4.2),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4.2),
        ('LEFTPADDING', (0, 0), (-1, -1), 7),
        ('RIGHTPADDING', (0, 0), (-1, -1), 7),
        ('LINEBELOW', (0, 0), (-1, -2), 0.4, RULE),
    ]
    if head:
        cmds += [('BACKGROUND', (0, 0), (-1, 0), TEAL_D), ('LINEBELOW', (0, 0), (-1, 0), 0, colors.white)]
    if zebra:
        for i in range(1 if head else 0, len(rows)):
            if (i - (1 if head else 0)) % 2 == 1:
                cmds.append(('BACKGROUND', (0, i), (-1, i), WASH))
    t.setStyle(TableStyle(cmds))
    return t


def shots(items, height=74 * mm):
    """A row of phone screenshots with captions underneath."""
    imgs, caps = [], []
    for fn, cap in items:
        p = os.path.join(SHOTS, fn)
        if not os.path.exists(p):
            print('MISSING', fn)
            continue
        from PIL import Image as PImage
        w, h = PImage.open(p).size
        im = Image(p, width=height * w / h, height=height)
        im.hAlign = 'CENTER'
        imgs.append(im)
        caps.append(Paragraph(cap, Cap))
    if not imgs:
        return Spacer(1, 1)
    avail = PW - 2 * M
    col = avail / len(imgs)
    t = Table([imgs, caps], colWidths=[col] * len(imgs))
    t.setStyle(TableStyle([
        ('VALIGN', (0, 0), (-1, 0), 'TOP'),
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ('TOPPADDING', (0, 1), (-1, 1), 5),
        ('BOTTOMPADDING', (0, 0), (-1, 0), 0),
        ('TOPPADDING', (0, 0), (-1, 0), 0),
    ]))
    return t


def bullets(items):
    return [Paragraph(f'<font color="#0E6E61">\u25aa</font>&nbsp;&nbsp;{t}', Bullet) for t in items]


def section(kicker, title):
    return [Paragraph(kicker.upper(), Kicker), Paragraph(title, H1),
            Spacer(1, 2), HR(), Spacer(1, 7)]


class HR(Table):
    def __init__(self):
        super().__init__([['']], colWidths=[PW - 2 * M], rowHeights=[0.9])
        self.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), TEAL),
                                  ('TOPPADDING', (0, 0), (-1, -1), 0),
                                  ('BOTTOMPADDING', (0, 0), (-1, -1), 0)]))

S = []

__all__ = [n for n in dir() if not n.startswith('_')]
