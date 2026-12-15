"""reports endpoints (split from api.py)."""
import sqlite3
import json
import uuid
import requests
import os
from datetime import datetime
from flask import jsonify, request
import shared_path  # noqa: F401  (must precede the shared-module imports)
from flask import Blueprint
from core import DB_PATH, _env_get, limiter
from auth_middleware import require_auth, require_role
from routes_ai import _call_ai, _get_ai_provider

bp = Blueprint("reports", __name__)


# ============================================================================
# REPORTS
# ============================================================================

try:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.lib.colors import HexColor
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
    from reportlab.lib.enums import TA_CENTER
    REPORTLAB_AVAILABLE = True
except ImportError:
    REPORTLAB_AVAILABLE = False

try:
    import openpyxl
    from openpyxl.styles import PatternFill, Font, Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    OPENPYXL_AVAILABLE = True
except ImportError:
    OPENPYXL_AVAILABLE = False

REPORTS_DIR = '/tmp/poirot_reports'  # container-private dir, created 0700 below  # nosec B108
os.makedirs(REPORTS_DIR, mode=0o700, exist_ok=True)

REPORT_TITLES = {
    'executive':  'Executive Summary',
    'alerts':     'Alerts Report',
    'trends':     'Trend Analysis',
    'compliance': 'Compliance Report',
}

DATE_RANGE_SQL = {
    '24h': '-1 day',
    '7d':  '-7 days',
    '30d': '-30 days',
    '90d': '-90 days',
}


def _get_alerts_for_report(date_range, filters):
    delta = DATE_RANGE_SQL.get(date_range, '-30 days')
    conditions = [f"last_seen >= datetime('now', '{delta}')"]
    params = []
    severities = filters.get('severities', [])
    if severities:
        conditions.append(f"severity IN ({','.join('?'*len(severities))})")
        params.extend(severities)
    statuses = filters.get('statuses', [])
    if statuses:
        conditions.append(f"status IN ({','.join('?'*len(statuses))})")
        params.extend(statuses)
    where = ' AND '.join(conditions)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        f"SELECT * FROM alerts WHERE {where} ORDER BY CASE severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, last_seen DESC LIMIT 10000",  # WHERE built from fixed strings and ? placeholders  # nosec B608
        params
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def _get_stats_for_report(alerts):
    by_sev, by_status, by_source = {}, {}, {}
    for a in alerts:
        by_sev[a['severity']]       = by_sev.get(a['severity'], 0) + 1
        by_status[a['status']]      = by_status.get(a['status'], 0) + 1
        by_source[a['data_source']] = by_source.get(a['data_source'], 0) + 1
    total  = len(alerts)
    closed = sum(by_status.get(s, 0) for s in ('CLOSED', 'FALSE_POSITIVE', 'ACKNOWLEDGED'))
    return {
        'total': total,
        'by_severity': by_sev,
        'by_status': by_status,
        'by_source': by_source,
        'remediation_rate': round(closed / total * 100, 1) if total else 0,
    }


def _generate_pdf_report(report_type, alerts, stats, title, date_range, ai_analysis=None):
    if not REPORTLAB_AVAILABLE:
        raise RuntimeError("reportlab not installed. Run: pip install reportlab")
    report_id = str(uuid.uuid4())
    filepath   = os.path.join(REPORTS_DIR, f"{report_id}.pdf")

    DARK   = HexColor('#0a0f1e')
    NAVY   = HexColor('#0d1b2a')
    CYAN   = HexColor('#00f0ff')
    GRAY   = HexColor('#6b7280')
    LGRAY  = HexColor('#e5e7eb')
    WHITE  = HexColor('#ffffff')
    ALT    = HexColor('#f9fafb')
    SEV_C  = {'CRITICAL': HexColor('#ef4444'), 'HIGH': HexColor('#f97316'),
               'MEDIUM': HexColor('#eab308'), 'LOW': HexColor('#22c55e')}

    doc = SimpleDocTemplate(filepath, pagesize=A4,
                            rightMargin=20*mm, leftMargin=20*mm,
                            topMargin=20*mm, bottomMargin=20*mm)
    S = getSampleStyleSheet()
    sH1   = ParagraphStyle('H1',   parent=S['Normal'], fontSize=22, textColor=WHITE,  fontName='Helvetica-Bold', spaceAfter=2)
    sH2   = ParagraphStyle('H2',   parent=S['Normal'], fontSize=12, textColor=CYAN,   fontName='Helvetica-Bold', spaceBefore=10, spaceAfter=5)
    sMeta = ParagraphStyle('Meta', parent=S['Normal'], fontSize=9,  textColor=GRAY)
    sBody = ParagraphStyle('Body', parent=S['Normal'], fontSize=9,  textColor=HexColor('#374151'), spaceAfter=3)
    sFoot = ParagraphStyle('Foot', parent=S['Normal'], fontSize=7,  textColor=GRAY,   alignment=TA_CENTER)

    story = []

    # Header
    hdr = Table([[Paragraph('<b>POIROT DSPM</b>', sH1),
                  Paragraph(datetime.now().strftime('%B %d, %Y'), sMeta)]], colWidths=['*', 55*mm])
    hdr.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),DARK),
                              ('TOPPADDING',(0,0),(-1,-1),14), ('BOTTOMPADDING',(0,0),(-1,-1),14),
                              ('LEFTPADDING',(0,0),(-1,-1),14), ('RIGHTPADDING',(0,0),(-1,-1),14),
                              ('VALIGN',(0,0),(-1,-1),'MIDDLE'), ('ALIGN',(1,0),(1,0),'RIGHT')]))
    story.append(hdr)

    sub = Table([[Paragraph(f'<b>{title}</b> &nbsp;<font color="#6b7280">· {date_range.upper()} period</font>',
                             ParagraphStyle('S', parent=S['Normal'], fontSize=11, textColor=CYAN, fontName='Helvetica-Bold'))]], colWidths=['*'])
    sub.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),NAVY),
                              ('TOPPADDING',(0,0),(-1,-1),7), ('BOTTOMPADDING',(0,0),(-1,-1),7),
                              ('LEFTPADDING',(0,0),(-1,-1),14), ('LINEBELOW',(0,0),(-1,-1),1.5,CYAN)]))
    story.append(sub)
    story.append(Spacer(1, 8*mm))

    # Stats row
    story.append(Paragraph('SECURITY OVERVIEW', sH2))
    sd = [['Total', 'Critical', 'High', 'Medium', 'Low', 'Remediation'],
          [str(stats['total']),
           str(stats['by_severity'].get('CRITICAL',0)),
           str(stats['by_severity'].get('HIGH',0)),
           str(stats['by_severity'].get('MEDIUM',0)),
           str(stats['by_severity'].get('LOW',0)),
           f"{stats['remediation_rate']}%"]]
    st = Table(sd, colWidths=['*']*6)
    st.setStyle(TableStyle([
        ('BACKGROUND',(0,0),(-1,0),DARK), ('TEXTCOLOR',(0,0),(-1,0),GRAY),
        ('FONTNAME',(0,0),(-1,0),'Helvetica'), ('FONTSIZE',(0,0),(-1,0),8),
        ('FONTSIZE',(0,1),(-1,1),18), ('FONTNAME',(0,1),(-1,1),'Helvetica-Bold'),
        ('TEXTCOLOR',(1,1),(1,1),SEV_C['CRITICAL']), ('TEXTCOLOR',(2,1),(2,1),SEV_C['HIGH']),
        ('TEXTCOLOR',(3,1),(3,1),SEV_C['MEDIUM']),   ('TEXTCOLOR',(4,1),(4,1),SEV_C['LOW']),
        ('TEXTCOLOR',(5,1),(5,1),CYAN),
        ('ALIGN',(0,0),(-1,-1),'CENTER'), ('TOPPADDING',(0,0),(-1,-1),8), ('BOTTOMPADDING',(0,0),(-1,-1),8),
        ('BOX',(0,0),(-1,-1),0.5,LGRAY), ('INNERGRID',(0,0),(-1,-1),0.5,LGRAY),
    ]))
    story.append(st)
    story.append(Spacer(1, 7*mm))

    # Findings table
    if report_type in ('executive', 'alerts', 'compliance'):
        story.append(Paragraph('TOP FINDINGS', sH2))
        top = [a for a in alerts if a['severity'] in ('CRITICAL','HIGH')][:15] if report_type == 'executive' else alerts[:50]
        if top:
            fd = [['Severity','Pattern','Source','Location','Status','Count']]
            for a in top:
                fd.append([a['severity'], a['pattern_name'][:32], a['data_source'][:14],
                            a['location'][:28], a['status'], str(a.get('count',1))])
            ft = Table(fd, colWidths=[18*mm,52*mm,24*mm,46*mm,22*mm,10*mm])
            fts = [('BACKGROUND',(0,0),(-1,0),DARK), ('TEXTCOLOR',(0,0),(-1,0),CYAN),
                   ('FONTNAME',(0,0),(-1,0),'Helvetica-Bold'), ('FONTSIZE',(0,0),(-1,-1),7.5),
                   ('ALIGN',(0,0),(-1,-1),'LEFT'), ('TOPPADDING',(0,0),(-1,-1),3), ('BOTTOMPADDING',(0,0),(-1,-1),3),
                   ('LEFTPADDING',(0,0),(-1,-1),4), ('ROWBACKGROUNDS',(0,1),(-1,-1),[WHITE,ALT]),
                   ('BOX',(0,0),(-1,-1),0.5,LGRAY), ('INNERGRID',(0,0),(-1,-1),0.25,LGRAY)]
            for i, row in enumerate(fd[1:], 1):
                c = SEV_C.get(row[0], GRAY)
                fts += [('TEXTCOLOR',(0,i),(0,i),c), ('FONTNAME',(0,i),(0,i),'Helvetica-Bold')]
            ft.setStyle(TableStyle(fts))
            story.append(ft)
        else:
            story.append(Paragraph('No critical or high findings in the selected period.', sBody))
        story.append(Spacer(1, 7*mm))

    # Trends section
    if report_type == 'trends':
        story.append(Paragraph('ALERT VOLUME BY DAY', sH2))
        conn = sqlite3.connect(DB_PATH)
        rows = conn.execute(
            "SELECT date(last_seen) as d, severity, count(*) as c FROM alerts "
            "WHERE last_seen >= datetime('now', '-90 days') GROUP BY d, severity ORDER BY d DESC LIMIT 200"
        ).fetchall()
        conn.close()
        if rows:
            td = [['Date','Critical','High','Medium','Low']]
            by_day = {}
            for d, sev, cnt in rows:
                if d not in by_day: by_day[d] = {}
                by_day[d][sev] = cnt
            for d in sorted(by_day.keys(), reverse=True)[:30]:
                td.append([d, str(by_day[d].get('CRITICAL',0)), str(by_day[d].get('HIGH',0)),
                            str(by_day[d].get('MEDIUM',0)), str(by_day[d].get('LOW',0))])
            tt = Table(td, colWidths=[35*mm,28*mm,28*mm,28*mm,28*mm])
            tt.setStyle(TableStyle([
                ('BACKGROUND',(0,0),(-1,0),DARK), ('TEXTCOLOR',(0,0),(-1,0),CYAN),
                ('FONTNAME',(0,0),(-1,0),'Helvetica-Bold'), ('FONTSIZE',(0,0),(-1,-1),8.5),
                ('ALIGN',(1,0),(-1,-1),'CENTER'), ('ROWBACKGROUNDS',(0,1),(-1,-1),[WHITE,ALT]),
                ('BOX',(0,0),(-1,-1),0.5,LGRAY), ('INNERGRID',(0,0),(-1,-1),0.25,LGRAY),
                ('TOPPADDING',(0,0),(-1,-1),4), ('BOTTOMPADDING',(0,0),(-1,-1),4),
            ]))
            story.append(tt)
        story.append(Spacer(1, 7*mm))

    # Compliance section
    if report_type == 'compliance':
        story.append(Paragraph('COMPLIANCE ASSESSMENT', sH2))
        pci_kw = ['credit card','visa','mastercard','cvv','iban','bank account']
        pii_kw = ['ssn','social security','email','phone','passport','driver']
        pci = [a for a in alerts if any(k in a['pattern_name'].lower() for k in pci_kw)]
        pii = [a for a in alerts if any(k in a['pattern_name'].lower() for k in pii_kw)]
        cd = [['Framework','Findings','Assessment'],
              ['PCI-DSS (Payment Card Data)', str(len(pci)), 'AT RISK' if pci else 'CLEAN'],
              ['PII (Personal Identifiable Info)', str(len(pii)), 'AT RISK' if pii else 'CLEAN']]
        ct = Table(cd, colWidths=[90*mm,30*mm,50*mm])
        ct.setStyle(TableStyle([
            ('BACKGROUND',(0,0),(-1,0),DARK), ('TEXTCOLOR',(0,0),(-1,0),CYAN),
            ('FONTNAME',(0,0),(-1,0),'Helvetica-Bold'), ('FONTSIZE',(0,0),(-1,-1),9),
            ('ROWBACKGROUNDS',(0,1),(-1,-1),[WHITE,ALT]),
            ('TEXTCOLOR',(2,1),(2,1),SEV_C['CRITICAL'] if pci else SEV_C['LOW']),
            ('TEXTCOLOR',(2,2),(2,2),SEV_C['CRITICAL'] if pii else SEV_C['LOW']),
            ('FONTNAME',(2,1),(2,-1),'Helvetica-Bold'),
            ('ALIGN',(1,0),(-1,-1),'CENTER'), ('TOPPADDING',(0,0),(-1,-1),6), ('BOTTOMPADDING',(0,0),(-1,-1),6),
            ('LEFTPADDING',(0,0),(0,-1),6), ('BOX',(0,0),(-1,-1),0.5,LGRAY), ('INNERGRID',(0,0),(-1,-1),0.25,LGRAY),
        ]))
        story.append(ct)
        story.append(Spacer(1, 7*mm))

    # Source breakdown
    if stats['by_source']:
        story.append(Paragraph('ALERTS BY DATA SOURCE', sH2))
        srd = [['Source','Count','% of Total']]
        for src, cnt in sorted(stats['by_source'].items(), key=lambda x: -x[1]):
            pct = round(cnt/stats['total']*100,1) if stats['total'] else 0
            srd.append([src, str(cnt), f"{pct}%"])
        srt = Table(srd, colWidths=[80*mm,40*mm,40*mm])
        srt.setStyle(TableStyle([
            ('BACKGROUND',(0,0),(-1,0),DARK), ('TEXTCOLOR',(0,0),(-1,0),CYAN),
            ('FONTNAME',(0,0),(-1,0),'Helvetica-Bold'), ('FONTSIZE',(0,0),(-1,-1),9),
            ('ALIGN',(1,0),(-1,-1),'CENTER'), ('ROWBACKGROUNDS',(0,1),(-1,-1),[WHITE,ALT]),
            ('TOPPADDING',(0,0),(-1,-1),5), ('BOTTOMPADDING',(0,0),(-1,-1),5),
            ('LEFTPADDING',(0,0),(0,-1),6), ('BOX',(0,0),(-1,-1),0.5,LGRAY), ('INNERGRID',(0,0),(-1,-1),0.25,LGRAY),
        ]))
        story.append(srt)

    # AI Analysis section
    if ai_analysis:
        story.append(Spacer(1, 7*mm))
        ai_hdr = Table([[Paragraph('<b>AI-POWERED SECURITY ANALYSIS</b>',
                          ParagraphStyle('AIH', parent=S['Normal'], fontSize=11, textColor=HexColor('#a855f7'),
                                         fontName='Helvetica-Bold'))]], colWidths=['*'])
        ai_hdr.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),HexColor('#1a0a2e')),
                                     ('TOPPADDING',(0,0),(-1,-1),8), ('BOTTOMPADDING',(0,0),(-1,-1),8),
                                     ('LEFTPADDING',(0,0),(-1,-1),14),
                                     ('LINEBELOW',(0,0),(-1,-1),1.5,HexColor('#a855f7'))]))
        story.append(ai_hdr)
        story.append(Spacer(1, 4*mm))
        sAI = ParagraphStyle('AI', parent=S['Normal'], fontSize=8.5, textColor=HexColor('#374151'),
                              spaceAfter=2, leading=13)
        sAIH = ParagraphStyle('AIH2', parent=S['Normal'], fontSize=9.5, textColor=HexColor('#a855f7'),
                               fontName='Helvetica-Bold', spaceBefore=5, spaceAfter=2)
        for line in ai_analysis.split('\n'):
            stripped = line.strip()
            if not stripped:
                story.append(Spacer(1, 2*mm))
            elif stripped.startswith('## '):
                story.append(Paragraph(stripped[3:], sAIH))
            elif stripped.startswith('# '):
                story.append(Paragraph(stripped[2:], sAIH))
            elif stripped.startswith('- ') or stripped.startswith('* '):
                story.append(Paragraph(f"• {stripped[2:]}", sAI))
            else:
                # Strip inline **bold** markers for PDF
                clean = stripped.replace('**', '')
                story.append(Paragraph(clean, sAI))
        story.append(Spacer(1, 4*mm))
        story.append(Paragraph('Analysis generated by Ollama AI · Not a substitute for professional security review',
                                ParagraphStyle('AIFoot', parent=S['Normal'], fontSize=7,
                                               textColor=HexColor('#9ca3af'), fontName='Helvetica-Oblique')))

    # Footer
    story.append(Spacer(1, 8*mm))
    story.append(HRFlowable(width='100%', thickness=0.5, color=LGRAY))
    story.append(Spacer(1, 3*mm))
    story.append(Paragraph(
        f"Generated by Poirot DSPM · {datetime.now().strftime('%Y-%m-%d %H:%M UTC')} · CONFIDENTIAL",
        sFoot))
    doc.build(story)
    return filepath, report_id


def _generate_excel_report(report_type, alerts, stats, title, date_range, ai_analysis=None):
    if not OPENPYXL_AVAILABLE:
        raise RuntimeError("openpyxl not installed. Run: pip install openpyxl")
    report_id = str(uuid.uuid4())
    filepath   = os.path.join(REPORTS_DIR, f"{report_id}.xlsx")
    wb = openpyxl.Workbook()

    DARK_F = PatternFill(start_color="0A0F1E", end_color="0A0F1E", fill_type="solid")
    NAVY_F = PatternFill(start_color="0D1B2A", end_color="0D1B2A", fill_type="solid")
    ALT_F  = PatternFill(start_color="F9FAFB", end_color="F9FAFB", fill_type="solid")
    SEV_F  = {'CRITICAL': PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid"),
               'HIGH':    PatternFill(start_color="FFEDD5", end_color="FFEDD5", fill_type="solid"),
               'MEDIUM':  PatternFill(start_color="FEF9C3", end_color="FEF9C3", fill_type="solid"),
               'LOW':     PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")}
    thin  = Border(left=Side(style='thin',color='E5E7EB'), right=Side(style='thin',color='E5E7EB'),
                   top=Side(style='thin',color='E5E7EB'), bottom=Side(style='thin',color='E5E7EB'))

    # Sheet 1: Summary
    ws = wb.active
    ws.title = "Summary"
    ws.merge_cells('A1:G1')
    ws['A1'] = f"POIROT DSPM — {title}"
    ws['A1'].font = Font(bold=True, color='00F0FF', size=14)
    ws['A1'].fill = DARK_F
    ws['A1'].alignment = Alignment(horizontal='center', vertical='center')
    ws.row_dimensions[1].height = 32

    ws.merge_cells('A2:G2')
    ws['A2'] = f"Period: {date_range.upper()}  |  Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}"
    ws['A2'].font = Font(color='6B7280', size=9)
    ws['A2'].fill = DARK_F
    ws['A2'].alignment = Alignment(horizontal='center')

    hdr_data = [('METRIC','VALUE'), ('Total Alerts', stats['total']),
                ('Critical', stats['by_severity'].get('CRITICAL',0)),
                ('High',     stats['by_severity'].get('HIGH',0)),
                ('Medium',   stats['by_severity'].get('MEDIUM',0)),
                ('Low',      stats['by_severity'].get('LOW',0)),
                ('Remediation Rate', f"{stats['remediation_rate']}%")]
    for i, (label, value) in enumerate(hdr_data, 4):
        ws[f'A{i}'] = label
        ws[f'B{i}'] = value
        if i == 4:
            ws[f'A{i}'].font = Font(bold=True, color='00F0FF')
            ws[f'B{i}'].font = Font(bold=True, color='00F0FF')
            ws[f'A{i}'].fill = NAVY_F
            ws[f'B{i}'].fill = NAVY_F
        else:
            ws[f'A{i}'].font = Font(size=10)
            ws[f'B{i}'].font = Font(bold=True, size=12)
            if i % 2 == 0:
                ws[f'A{i}'].fill = ALT_F
                ws[f'B{i}'].fill = ALT_F

    r = 12
    ws[f'A{r}'] = 'SOURCE'; ws[f'B{r}'] = 'COUNT'
    ws[f'A{r}'].font = Font(bold=True, color='00F0FF'); ws[f'B{r}'].font = Font(bold=True, color='00F0FF')
    ws[f'A{r}'].fill = NAVY_F; ws[f'B{r}'].fill = NAVY_F
    for src, cnt in sorted(stats['by_source'].items(), key=lambda x: -x[1]):
        r += 1
        ws[f'A{r}'] = src; ws[f'B{r}'] = cnt
    ws.column_dimensions['A'].width = 30
    ws.column_dimensions['B'].width = 16

    # Sheet 2: Alerts
    ws2 = wb.create_sheet("Alerts")
    hdrs = ['Severity','Pattern','Data Source','Location','Status','First Seen','Last Seen','Count']
    for ci, h in enumerate(hdrs, 1):
        c = ws2.cell(row=1, column=ci, value=h)
        c.font = Font(bold=True, color='00F0FF')
        c.fill = DARK_F
        c.alignment = Alignment(horizontal='center')
        c.border = thin
    for ri, a in enumerate(alerts, 2):
        row_vals = [a['severity'], a['pattern_name'], a['data_source'], a['location'],
                    a['status'], a['first_seen'], a['last_seen'], a.get('count',1)]
        sf = SEV_F.get(a['severity'])
        for ci, v in enumerate(row_vals, 1):
            c = ws2.cell(row=ri, column=ci, value=v)
            c.border = thin
            if ci == 1 and sf:
                c.fill = sf
                c.font = Font(bold=True)
            elif ri % 2 == 0:
                c.fill = ALT_F
    for ci, w in enumerate([12,35,20,35,15,20,20,8], 1):
        ws2.column_dimensions[get_column_letter(ci)].width = w
    ws2.freeze_panes = 'A2'
    ws2.auto_filter.ref = f"A1:H{len(alerts)+1}"

    # AI Analysis sheet
    if ai_analysis:
        ws3 = wb.create_sheet("AI Analysis")
        ws3.merge_cells('A1:C1')
        ws3['A1'] = "AI-POWERED SECURITY ANALYSIS"
        ws3['A1'].font = Font(bold=True, color='A855F7', size=13)
        ws3['A1'].fill = PatternFill(start_color="1A0A2E", end_color="1A0A2E", fill_type="solid")
        ws3['A1'].alignment = Alignment(horizontal='left', vertical='center')
        ws3.row_dimensions[1].height = 28

        ws3['A2'] = "Generated by Ollama AI"
        ws3['A2'].font = Font(italic=True, color='9CA3AF', size=8)
        ws3['A2'].fill = PatternFill(start_color="1A0A2E", end_color="1A0A2E", fill_type="solid")

        row = 4
        for line in ai_analysis.split('\n'):
            stripped = line.strip()
            if not stripped:
                row += 1
                continue
            c = ws3.cell(row=row, column=1, value=stripped.lstrip('#- *'))
            if stripped.startswith('## ') or stripped.startswith('# '):
                c.font = Font(bold=True, color='A855F7', size=11)
            elif stripped.startswith('- ') or stripped.startswith('* '):
                ws3.cell(row=row, column=1, value=f"  •  {stripped[2:]}")
                c.font = Font(size=10)
            else:
                c.font = Font(size=10)
            row += 1
        ws3.column_dimensions['A'].width = 80

    wb.save(filepath)
    return filepath, report_id


def _generate_json_report(report_type, alerts, stats, title, date_range, filters, ai_analysis=None):
    report_id = str(uuid.uuid4())
    filepath   = os.path.join(REPORTS_DIR, f"{report_id}.json")
    data = {
        'report': {'id': report_id, 'type': report_type, 'title': title,
                   'generated_at': datetime.now().isoformat(), 'period': date_range, 'filters': filters},
        'summary': stats,
        'alerts': alerts,
    }
    if ai_analysis:
        data['ai_analysis'] = {'content': ai_analysis, 'generated_by': 'Ollama'}
    with open(filepath, 'w') as f:
        json.dump(data, f, indent=2, default=str)
    return filepath, report_id


@bp.route('/api/reports/generate', methods=['POST'])
@limiter.limit("30 per minute")
@require_role('admin', 'analyst')
def generate_report():
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'JSON body required'}), 400
        report_type = data.get('type', 'executive')
        format_type = data.get('format', 'pdf')
        date_range  = data.get('dateRange', '30d')
        filters     = data.get('filters', {})
        ai_analysis = data.get('aiAnalysis') or None   # optional AI text
        if report_type not in REPORT_TITLES:
            return jsonify({'error': f'Unknown report type: {report_type}'}), 400
        if format_type not in ('pdf', 'excel', 'json'):
            return jsonify({'error': f'Unknown format: {format_type}'}), 400
        title   = REPORT_TITLES[report_type]
        alerts  = _get_alerts_for_report(date_range, filters)
        stats   = _get_stats_for_report(alerts)
        if format_type == 'pdf':
            filepath, report_id = _generate_pdf_report(report_type, alerts, stats, title, date_range, ai_analysis)
        elif format_type == 'excel':
            filepath, report_id = _generate_excel_report(report_type, alerts, stats, title, date_range, ai_analysis)
        else:
            filepath, report_id = _generate_json_report(report_type, alerts, stats, title, date_range, filters, ai_analysis)
        file_size = os.path.getsize(filepath)
        conn = sqlite3.connect(DB_PATH)
        conn.execute(
            'INSERT INTO reports (id,type,format,title,status,file_path,file_size,date_range,filters) VALUES (?,?,?,?,?,?,?,?,?)',
            (report_id, report_type, format_type, title, 'completed', filepath, file_size, date_range, json.dumps(filters))
        )
        conn.commit()
        conn.close()
        return jsonify({'message': 'Report generated successfully', 'report_id': report_id,
                        'download_url': f'/api/reports/{report_id}/download?format={format_type}',
                        'file_size': file_size})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/reports', methods=['GET'])
@require_auth
def list_reports():
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        rows = conn.execute('SELECT * FROM reports ORDER BY created_at DESC LIMIT 100').fetchall()
        conn.close()
        reports = []
        for row in rows:
            r = dict(row)
            r['filters']      = json.loads(r.get('filters') or '{}')
            r['download_url'] = f"/api/reports/{r['id']}/download?format={r['format']}"
            reports.append(r)
        return jsonify({'reports': reports})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/reports/<report_id>/download', methods=['GET'])
@require_auth
def download_report(report_id):
    from flask import send_file as _send_file
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        row = conn.execute('SELECT * FROM reports WHERE id = ?', (report_id,)).fetchone()
        conn.close()
        if not row:
            return jsonify({'error': 'Report not found'}), 404
        fp = row['file_path']
        if not fp or not os.path.exists(fp):
            return jsonify({'error': 'Report file not found on disk'}), 404
        mime_map = {'pdf': 'application/pdf',
                    'excel': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    'json': 'application/json'}
        ext_map  = {'pdf': 'pdf', 'excel': 'xlsx', 'json': 'json'}
        fmt  = row['format']
        name = f"poirot_{row['type']}_{datetime.now().strftime('%Y%m%d')}.{ext_map.get(fmt,'bin')}"
        return _send_file(fp, mimetype=mime_map.get(fmt,'application/octet-stream'),
                          as_attachment=True, download_name=name)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/reports/<report_id>', methods=['DELETE'])
@limiter.limit("30 per minute")
@require_role('admin')
def delete_report(report_id):
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        row = conn.execute('SELECT * FROM reports WHERE id = ?', (report_id,)).fetchone()
        if row and row['file_path'] and os.path.exists(row['file_path']):
            os.remove(row['file_path'])
        conn.execute('DELETE FROM reports WHERE id = ?', (report_id,))
        conn.commit()
        conn.close()
        return jsonify({'message': 'Report deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/reports/analyze', methods=['POST'])
@limiter.limit("30 per minute")
@require_role('admin', 'analyst')
def analyze_report():
    """Generate AI security analysis using configured AI provider (Ollama or OpenRouter)."""
    import time as _time
    try:
        data = request.get_json() or {}

        # Build prompt
        stats   = data.get('stats', {})
        alerts  = data.get('alerts', [])
        dr      = data.get('dateRange', 'unknown')
        rtype   = data.get('type', 'executive')

        # Aggregate top patterns from alert list
        patterns: dict = {}
        for a in alerts[:20]:
            pname = a.get('pattern_name', 'Unknown')
            patterns[pname] = patterns.get(pname, 0) + a.get('count', 1)
        top_patterns = sorted(patterns.items(), key=lambda x: x[1], reverse=True)[:5]
        top_str = ', '.join(f"{p[0]} ({p[1]})" for p in top_patterns) or 'None detected'

        # Per-type system persona + tailored output structure
        type_prompts = {
            'executive': {
                'persona': (
                    "You are a Chief Information Security Officer (CISO) preparing a concise briefing "
                    "for the Board of Directors and C-suite. Your language is business-focused: avoid "
                    "technical jargon, translate risk into business impact (revenue, reputation, regulatory "
                    "fines), and keep recommendations strategic and budget-aware."
                ),
                'sections': (
                    "1. **Business Risk Summary** (2-3 sentences)\n"
                    "   - Overall risk posture and the single most critical exposure\n\n"
                    "2. **Top 3 Business Impacts**\n"
                    "   - What could go wrong if unaddressed (regulatory, financial, reputational)\n\n"
                    "3. **Risk Rating**: CRITICAL / HIGH / MEDIUM / LOW — one-sentence justification\n\n"
                    "4. **Strategic Recommendations** (3 bullet points)\n"
                    "   - Executive-level actions, ownership, and expected outcomes"
                ),
            },
            'alerts': {
                'persona': (
                    "You are a Senior Security Analyst (SOC Tier 2/3) performing operational triage. "
                    "Your audience is the security operations team. Be technical, precise, and focus on "
                    "which alerts need immediate attention, likely false-positive patterns, and the most "
                    "efficient remediation order."
                ),
                'sections': (
                    "1. **Triage Summary** (2-3 sentences)\n"
                    "   - Alert volume, noise vs. signal assessment\n\n"
                    "2. **Priority Findings** (top 5 bullet points)\n"
                    "   - Pattern name, source, why it matters, confidence level\n\n"
                    "3. **Noise / False Positive Candidates**\n"
                    "   - Patterns likely to be benign based on context\n\n"
                    "4. **Immediate Actions** (3 steps)\n"
                    "   - Specific, technical steps for the SOC team to take right now"
                ),
            },
            'trends': {
                'persona': (
                    "You are a Data Security Threat Intelligence Analyst. Your audience is the security "
                    "architecture team. Focus on temporal patterns, emerging threats, anomalies compared "
                    "to expected baselines, and predictive insights about where risk is growing."
                ),
                'sections': (
                    "1. **Trend Overview** (2-3 sentences)\n"
                    "   - Direction of risk: improving, stable, or deteriorating\n\n"
                    "2. **Notable Patterns & Anomalies** (3-5 bullet points)\n"
                    "   - Spikes, new patterns, sources gaining/losing activity\n\n"
                    "3. **Trajectory Forecast**\n"
                    "   - Where this is heading if current trend continues\n\n"
                    "4. **Architectural Recommendations** (3 bullet points)\n"
                    "   - Long-term controls, detection improvements, monitoring gaps to close"
                ),
            },
            'compliance': {
                'persona': (
                    "You are a GRC (Governance, Risk & Compliance) specialist with deep expertise in "
                    "PCI-DSS v4, GDPR, HIPAA, and SOC 2. Your audience is the compliance and legal team. "
                    "Map findings to specific regulatory requirements, quantify exposure, and prioritize "
                    "by regulatory deadline and fine risk."
                ),
                'sections': (
                    "1. **Compliance Status Summary** (2-3 sentences)\n"
                    "   - Which regulations are at risk and overall compliance posture\n\n"
                    "2. **Regulatory Mapping** (bullet points)\n"
                    "   - For each critical finding: map to PCI-DSS requirement, GDPR article, or "
                    "HIPAA safeguard as applicable\n\n"
                    "3. **Exposure & Liability**\n"
                    "   - Potential fine ranges, breach notification obligations\n\n"
                    "4. **Remediation Roadmap** (3 prioritized steps)\n"
                    "   - Ordered by regulatory urgency, with suggested ownership (DPO, CISO, DevOps)"
                ),
            },
        }

        ptype   = type_prompts.get(rtype, type_prompts['executive'])
        persona = ptype['persona']
        sections = ptype['sections']

        prompt = f"""## DSPM SCAN DATA
- **Report Type**: {rtype.upper()}
- **Scan Period**: {dr}
- **Total Alerts**: {stats.get('total_alerts', 0)}
- **Severity Breakdown**:
  - Critical: {stats.get('critical', 0)}
  - High: {stats.get('high', 0)}
  - Medium: {stats.get('medium', 0)}
  - Low: {stats.get('low', 0)}
- **Data Sources**: {json.dumps(stats.get('by_source', {}), indent=2)}
- **Top Detected Patterns**: {top_str}

## YOUR ANALYSIS
Respond with the following sections in clean Markdown. Be professional, specific, and concise.

{sections}"""

        start = _time.time()

        ai_result = _call_ai(prompt, system_prompt=persona, temperature=0.7, max_tokens=600, timeout=120)
        duration = int((_time.time() - start) * 1000)

        return jsonify({
            'analysis':          ai_result['text'],
            'model':             ai_result['model'],
            'provider':          _get_ai_provider(),
            'duration_ms':       duration,
            'prompt_tokens':     ai_result['prompt_tokens'],
            'completion_tokens': ai_result['completion_tokens'],
        })

    except requests.exceptions.ConnectionError:
        provider = _get_ai_provider()
        if provider == 'openrouter':
            return jsonify({'error': 'Cannot connect to OpenRouter', 'message': 'Check your internet connection.'}), 503
        return jsonify({
            'error':   'Cannot connect to Ollama',
            'message': f"Make sure Ollama is running. Configured URL: {_env_get('OLLAMA_URL') or 'http://host.docker.internal:11434'}",
        }), 503
    except requests.exceptions.Timeout:
        return jsonify({'error': f'{_get_ai_provider()} timed out', 'message': 'The model took too long to respond (>120s).'}), 504
    except RuntimeError as e:
        return jsonify({'error': str(e)}), 400
    except Exception as e:
        return jsonify({'error': 'Analysis failed', 'message': str(e)}), 500


# Initialize DB tables and scheduler on app startup
