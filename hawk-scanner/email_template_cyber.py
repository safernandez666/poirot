#!/usr/bin/env python3
"""
Cyber-themed HTML Email Template for Poirot DSPM
Modern dark design with neon accents matching the dashboard UI
"""

from datetime import datetime


def generate_cyber_email_html(summary, analysis_text, recommendations_html, dashboard_url="http://localhost:8080"):
    """
    Generate a cyber-themed HTML email with dark background and neon accents.
    
    Args:
        summary: Dict with 'total_findings', 'by_severity', 'by_source', 'by_pattern'
        analysis_text: HTML string with the AI analysis
        recommendations_html: HTML string with <li> items
        dashboard_url: URL to the dashboard
    
    Returns:
        Complete HTML email string
    """
    
    # Extract data
    by_sev = summary.get('by_severity', {})
    by_src = summary.get('by_source', {})
    by_pat = summary.get('by_pattern', {})
    total = summary.get('total_findings', 0)
    
    critical = by_sev.get('CRITICAL', 0)
    high = by_sev.get('HIGH', 0)
    medium = by_sev.get('MEDIUM', 0)
    low = by_sev.get('LOW', 0)
    
    fecha = datetime.now().strftime('%m/%d/%Y %H:%M')
    
    # Determine risk level
    if critical > 0:
        risk_level = "Critical"
        risk_class = "critical"
    elif high > 0:
        risk_level = "High"
        risk_class = "high"
    elif medium > 0:
        risk_level = "Medium"
        risk_class = "medium"
    else:
        risk_level = "Low"
        risk_class = "low"
    
    # Build severity bar chart segments
    max_val = max(total, 1)
    segments = []
    colors = ['#ef4444', '#f97316', '#eab308', '#22c55e']
    values = [critical, high, medium, low]
    
    for color, value in zip(colors, values):
        if value > 0:
            pct = (value / max_val) * 100
            segments.append(f'<div class="severity-bar-segment" style="width: {pct}%; background: {color};"></div>')
    
    severity_bar_segments = '\n            '.join(segments) if segments else '<div class="severity-bar-segment" style="width: 100%; background: #334155;"></div>'
    
    # Build pattern rows
    top_patterns = sorted(by_pat.items(), key=lambda x: x[1], reverse=True)[:7]
    pattern_rows = ''
    for i, (pat, count) in enumerate(top_patterns):
        bg = 'rgba(255,255,255,0.01)' if i % 2 == 0 else 'transparent'
        pattern_rows += f'''            <tr style="background: {bg};">
              <td class="pattern-name">{pat}</td>
              <td class="pattern-count">{count}</td>
            </tr>\n'''
    
    # Build source rows with icons
    source_icons = {
        'mysql': '🗄️',
        's3': '☁️',
        'gdrive': '📁',
        'onedrive': '📁',
        'sharepoint': '🏢',
        'postgres': '🐘',
        'mariadb': '🐬',
    }
    source_labels = {
        'mysql': 'MySQL Database',
        's3': 'Amazon S3',
        'gdrive': 'Google Drive',
        'onedrive': 'OneDrive',
        'sharepoint': 'SharePoint Online',
        'postgres': 'PostgreSQL',
        'mariadb': 'MariaDB',
    }
    
    source_rows = ''
    for i, (src, count) in enumerate(by_src.items()):
        bg = 'rgba(255,255,255,0.01)' if i % 2 == 0 else 'transparent'
        icon = source_icons.get(src.lower(), '📄')
        label = source_labels.get(src.lower(), src.upper())
        source_rows += f'''            <tr style="background: {bg};">
              <td>
                <span class="source-badge">{icon} {label}</span>
              </td>
              <td class="pattern-count">{count}</td>
            </tr>\n'''
    
    # Settings URL
    settings_url = f"{dashboard_url}/settings"
    
    # Build HTML
    html = f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Poirot DSPM - Security Report</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');
    
    * {{ margin: 0; padding: 0; box-sizing: border-box; }}
    
    body {{
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      background: #0a0a0f;
      color: #e2e8f0;
      line-height: 1.6;
    }}
    
    .container {{
      max-width: 680px;
      margin: 0 auto;
      background: #0a0a0f;
    }}
    
    .header {{
      background: linear-gradient(135deg, rgba(0,240,255,0.1) 0%, rgba(139,92,246,0.1) 100%);
      border-bottom: 1px solid rgba(0,240,255,0.2);
      padding: 40px 30px;
      text-align: center;
      position: relative;
      overflow: hidden;
    }}
    
    .header::before {{
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: 
        linear-gradient(90deg, rgba(0,240,255,0.03) 1px, transparent 1px),
        linear-gradient(rgba(0,240,255,0.03) 1px, transparent 1px);
      background-size: 20px 20px;
      pointer-events: none;
    }}
    
    .logo {{
      display: inline-flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 12px;
    }}
    
    .logo-icon {{
      width: 48px;
      height: 48px;
      display: flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 0 8px rgba(0,240,255,0.3));
    }}
    
    .logo-text {{ text-align: left; }}
    
    .logo-title {{
      font-size: 24px;
      font-weight: 700;
      color: #ffffff;
      letter-spacing: -0.5px;
    }}
    
    .logo-subtitle {{
      font-size: 11px;
      color: #00f0ff;
      text-transform: uppercase;
      letter-spacing: 3px;
      font-weight: 600;
    }}
    
    .header-date {{
      font-size: 13px;
      color: #94a3b8;
      margin-top: 8px;
      font-family: 'JetBrains Mono', monospace;
    }}
    
    .status-badge {{
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 16px;
      background: rgba(239,68,68,0.1);
      border: 1px solid rgba(239,68,68,0.3);
      border-radius: 20px;
      margin-top: 20px;
      color: #ef4444;
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 1px;
    }}
    
    .status-badge.high {{
      background: rgba(249,115,22,0.1);
      border-color: rgba(249,115,22,0.3);
      color: #f97316;
    }}
    
    .status-badge.medium {{
      background: rgba(234,179,8,0.1);
      border-color: rgba(234,179,8,0.3);
      color: #eab308;
    }}
    
    .status-badge.low {{
      background: rgba(34,197,94,0.1);
      border-color: rgba(34,197,94,0.3);
      color: #22c55e;
    }}
    
    .content {{ padding: 30px; }}
    
    .section {{
      background: rgba(255,255,255,0.02);
      border: 1px solid rgba(255,255,255,0.06);
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 24px;
    }}
    
    .section-title {{
      font-size: 14px;
      font-weight: 600;
      color: #00f0ff;
      text-transform: uppercase;
      letter-spacing: 2px;
      margin-bottom: 20px;
      display: flex;
      align-items: center;
      gap: 10px;
    }}
    
    .section-title::before {{
      content: '';
      width: 4px;
      height: 16px;
      background: linear-gradient(to bottom, #00f0ff, #8b5cf6);
      border-radius: 2px;
    }}
    
    .severity-grid {{
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 20px;
    }}
    
    @media (max-width: 600px) {{
      .severity-grid {{ grid-template-columns: repeat(2, 1fr); }}
    }}
    
    .severity-card {{
      background: rgba(255,255,255,0.03);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 12px;
      padding: 20px 12px;
      text-align: center;
      position: relative;
      overflow: hidden;
    }}
    
    .severity-card.critical {{
      border-color: rgba(239,68,68,0.3);
      box-shadow: 0 0 20px rgba(239,68,68,0.1);
    }}
    
    .severity-card.high {{
      border-color: rgba(249,115,22,0.3);
      box-shadow: 0 0 20px rgba(249,115,22,0.1);
    }}
    
    .severity-card.medium {{
      border-color: rgba(234,179,8,0.3);
      box-shadow: 0 0 20px rgba(234,179,8,0.1);
    }}
    
    .severity-card.low {{
      border-color: rgba(34,197,94,0.3);
      box-shadow: 0 0 20px rgba(34,197,94,0.1);
    }}
    
    .severity-card::before {{
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 2px;
      background: currentColor;
      opacity: 0.5;
    }}
    
    .severity-count {{
      font-size: 32px;
      font-weight: 700;
      margin-bottom: 4px;
      font-family: 'JetBrains Mono', monospace;
    }}
    
    .severity-card.critical .severity-count {{ color: #ef4444; }}
    .severity-card.high .severity-count {{ color: #f97316; }}
    .severity-card.medium .severity-count {{ color: #eab308; }}
    .severity-card.low .severity-count {{ color: #22c55e; }}
    
    .severity-label {{
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #64748b;
    }}
    
    .total-bar {{
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px;
      background: rgba(0,240,255,0.05);
      border: 1px solid rgba(0,240,255,0.1);
      border-radius: 10px;
      margin-top: 16px;
    }}
    
    .total-label {{ font-size: 13px; color: #94a3b8; }}
    
    .total-value {{
      font-size: 20px;
      font-weight: 700;
      color: #00f0ff;
      font-family: 'JetBrains Mono', monospace;
    }}
    
    .data-table {{
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
    }}
    
    .data-table th {{
      text-align: left;
      padding: 12px 16px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #64748b;
      border-bottom: 1px solid rgba(255,255,255,0.06);
    }}
    
    .data-table td {{
      padding: 14px 16px;
      font-size: 14px;
      border-bottom: 1px solid rgba(255,255,255,0.03);
    }}
    
    .data-table tr:last-child td {{ border-bottom: none; }}
    
    .pattern-name {{
      color: #e2e8f0;
      font-weight: 500;
    }}
    
    .pattern-count {{
      color: #00f0ff;
      font-weight: 600;
      font-family: 'JetBrains Mono', monospace;
      text-align: right;
    }}
    
    .source-badge {{
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      background: rgba(139,92,246,0.1);
      border: 1px solid rgba(139,92,246,0.2);
      border-radius: 6px;
      font-size: 12px;
      color: #a78bfa;
    }}
    
    .analysis-box {{
      background: linear-gradient(135deg, rgba(0,240,255,0.05) 0%, rgba(139,92,246,0.05) 100%);
      border-left: 3px solid #00f0ff;
      border-radius: 0 12px 12px 0;
      padding: 20px;
      margin: 20px 0;
    }}
    
    .analysis-text {{
      font-size: 14px;
      line-height: 1.8;
      color: #cbd5e1;
    }}
    
    .analysis-text strong {{
      color: #00f0ff;
      font-weight: 600;
    }}
    
    .recommendations-box {{
      background: rgba(34,197,94,0.05);
      border-left: 3px solid #22c55e;
      border-radius: 0 12px 12px 0;
      padding: 20px;
    }}
    
    .recommendations-list {{
      list-style: none;
      padding: 0;
    }}
    
    .recommendations-list li {{
      position: relative;
      padding-left: 24px;
      margin-bottom: 12px;
      font-size: 14px;
      color: #cbd5e1;
      line-height: 1.6;
    }}
    
    .recommendations-list li::before {{
      content: '→';
      position: absolute;
      left: 0;
      color: #22c55e;
      font-weight: 700;
    }}
    
    .cta-section {{
      text-align: center;
      padding: 30px;
      background: rgba(255,255,255,0.01);
      border-top: 1px solid rgba(255,255,255,0.06);
    }}
    
    .cta-button {{
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 14px 28px;
      background: linear-gradient(135deg, #00f0ff 0%, #8b5cf6 100%);
      color: #0a0a0f;
      font-size: 14px;
      font-weight: 600;
      text-decoration: none;
      border-radius: 8px;
      box-shadow: 0 4px 20px rgba(0,240,255,0.3);
    }}
    
    .footer {{
      padding: 30px;
      text-align: center;
      background: rgba(255,255,255,0.01);
      border-top: 1px solid rgba(255,255,255,0.06);
    }}
    
    .footer-text {{
      font-size: 12px;
      color: #64748b;
    }}
    
    .footer-text a {{
      color: #00f0ff;
      text-decoration: none;
    }}
    
    .severity-bar-chart {{ margin: 20px 0; }}
    
    .severity-bar {{
      display: flex;
      height: 8px;
      border-radius: 4px;
      overflow: hidden;
      margin-bottom: 12px;
    }}
    
    .severity-bar-segment {{ height: 100%; }}
    
    .severity-bar-legend {{
      display: flex;
      justify-content: center;
      gap: 20px;
      flex-wrap: wrap;
    }}
    
    .legend-item {{
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: #64748b;
    }}
    
    .legend-dot {{
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }}
  </style>
</head>
<body>
  <div class="container">
    <!-- Header -->
    <div class="header">
      <div class="logo">
        <div class="logo-icon">
          <svg viewBox="0 0 200 200" width="48" height="48" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="shieldGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="#00f0ff"/>
                <stop offset="100%" stop-color="#00a8cc"/>
              </linearGradient>
            </defs>
            <!-- Shield Outline -->
            <path d="M 100 15 L 170 38 L 170 100 Q 170 150 100 185 Q 30 150 30 100 L 30 38 Z" 
                  fill="none" stroke="#00f0ff" stroke-width="3" stroke-linejoin="round"/>
            <!-- Inner Shield Line -->
            <path d="M 100 28 L 158 46 L 158 100 Q 158 142 100 170 Q 42 142 42 100 L 42 46 Z" 
                  fill="none" stroke="#00f0ff" stroke-width="1.5" opacity="0.5"/>
            <!-- Hat -->
            <ellipse cx="100" cy="70" rx="42" ry="10" fill="#0a0a0f" stroke="#00f0ff" stroke-width="2"/>
            <path d="M 58 70 C 58 70, 56 45, 67 34 C 76 25, 88 22, 100 22 C 112 22, 124 25, 133 34 C 144 45, 142 70, 142 70 Z" 
                  fill="url(#shieldGrad)"/>
            <!-- Mustache -->
            <path d="M 100 98 L 95 96 Q 87 94, 79 96 Q 70 98, 61 94 Q 56 92, 54 88 Q 58 94, 67 98 Q 76 102, 85 100 Q 93 98, 97 99 L 100 100 L 103 99 Q 107 98, 115 100 Q 124 102, 133 98 Q 142 94, 146 88 Q 144 92, 139 94 Q 130 98, 121 96 Q 113 94, 105 96 Z" 
                  fill="white"/>
            <!-- Checkmark -->
            <path d="M 72 125 L 90 145 L 128 108" stroke="#22c55e" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <div class="logo-text">
          <div class="logo-title">Poirot</div>
          <div class="logo-subtitle">DSPM</div>
        </div>
      </div>
      
      <div class="header-date">Scan Report — {fecha}</div>
      
      <div class="status-badge {risk_class}">
        {risk_level} Risk Detected
      </div>
    </div>
    
    <!-- Content -->
    <div class="content">
      <!-- Summary Section -->
      <div class="section">
        <div class="section-title">Threat Summary</div>
        
        <!-- Severity Bar Chart -->
        <div class="severity-bar-chart">
          <div class="severity-bar">
            {severity_bar_segments}
          </div>
          <div class="severity-bar-legend">
            <div class="legend-item"><div class="legend-dot" style="background:#ef4444"></div>Critical</div>
            <div class="legend-item"><div class="legend-dot" style="background:#f97316"></div>High</div>
            <div class="legend-item"><div class="legend-dot" style="background:#eab308"></div>Medium</div>
            <div class="legend-item"><div class="legend-dot" style="background:#22c55e"></div>Low</div>
          </div>
        </div>
        
        <!-- Severity Cards -->
        <div class="severity-grid">
          <div class="severity-card critical">
            <div class="severity-count">{critical}</div>
            <div class="severity-label">Critical</div>
          </div>
          <div class="severity-card high">
            <div class="severity-count">{high}</div>
            <div class="severity-label">High</div>
          </div>
          <div class="severity-card medium">
            <div class="severity-count">{medium}</div>
            <div class="severity-label">Medium</div>
          </div>
          <div class="severity-card low">
            <div class="severity-count">{low}</div>
            <div class="severity-label">Low</div>
          </div>
        </div>
        
        <div class="total-bar">
          <span class="total-label">Total Findings</span>
          <span class="total-value">{total}</span>
        </div>
      </div>
      
      <!-- Patterns Section -->
      <div class="section">
        <div class="section-title">Detected Patterns</div>
        <table class="data-table">
          <thead>
            <tr>
              <th>Pattern</th>
              <th style="text-align: right;">Detections</th>
            </tr>
          </thead>
          <tbody>
{pattern_rows}
          </tbody>
        </table>
      </div>
      
      <!-- Sources Section -->
      <div class="section">
        <div class="section-title">Data Sources</div>
        <table class="data-table">
          <thead>
            <tr>
              <th>Source</th>
              <th style="text-align: right;">Findings</th>
            </tr>
          </thead>
          <tbody>
{source_rows}
          </tbody>
        </table>
      </div>
      
      <!-- AI Analysis Section -->
      <div class="section">
        <div class="section-title">Security Analysis</div>
        <div class="analysis-box">
          <div class="analysis-text">{analysis_text}</div>
        </div>
      </div>
      
      <!-- Recommendations Section -->
      <div class="section">
        <div class="section-title">Recommendations</div>
        <div class="recommendations-box">
          <ul class="recommendations-list">
{recommendations_html}
          </ul>
        </div>
      </div>
    </div>
    
    <!-- CTA -->
    <div class="cta-section">
      <a href="{dashboard_url}" class="cta-button">
        <span>View Full Report</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M7 17L17 7M17 7H7M17 7V17"/>
        </svg>
      </a>
    </div>
    
    <!-- Footer -->
    <div class="footer">
      <p class="footer-text">
        Generated by Poirot Data Security Posture Management<br>
        <a href="{dashboard_url}">Access Dashboard</a> • 
        <a href="{settings_url}">Notification Settings</a>
      </p>
    </div>
  </div>
</body>
</html>'''
    
    return html


# Example usage / test
if __name__ == "__main__":
    test_summary = {
        'total_findings': 12,
        'by_severity': {'CRITICAL': 1, 'HIGH': 3, 'MEDIUM': 6, 'LOW': 2},
        'by_source': {'mysql': 8, 's3': 4},
        'by_pattern': {
            'Email Address': 3,
            'Private Key': 2,
            'AWS Access Key': 2,
            'Credit Card': 2,
            'SSN': 1,
            'JWT Token': 1,
            'Bitcoin Address': 1
        }
    }
    
    test_analysis = """The security scan has identified <strong>12 sensitive data exposures</strong> across your test environment. 
    
The presence of <strong>1 CRITICAL finding</strong> (Private Key in S3) requires immediate attention as it could lead to complete infrastructure compromise.

Data sources show even distribution between MySQL (8 findings) and S3 (4 findings), indicating widespread exposure rather than isolated incidents."""
    
    test_recommendations = '''            <li>Immediately rotate the exposed Private Key and review S3 bucket policies</li>
            <li>Implement automated secrets scanning in CI/CD pipelines</li>
            <li>Enable encryption at rest for all database columns containing PII</li>
            <li>Conduct access audit for affected data sources within 24 hours</li>'''
    
    html = generate_cyber_email_html(test_summary, test_analysis, test_recommendations)
    print(html)
