#!/usr/bin/env python3
"""
Dark Cyber Email Template for Poirot DSPM
Tema oscuro con fondo negro y acentos cyan - Estética dashboard
"""

from datetime import datetime


def generate_dark_cyber_email_html(summary, analysis_text, recommendations_html, dashboard_url="http://localhost:8080"):
    """
    Generate a dark-themed HTML email with cyber aesthetics.
    
    Args:
        summary: Dict with 'total_findings', 'by_severity', 'by_source', 'by_pattern'
        analysis_text: HTML string with the AI analysis
        recommendations_html: HTML string with <li> items
        dashboard_url: URL to the dashboard
    
    Returns:
        Complete HTML email string (dark theme)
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
        risk_color = "#ef4444"
        risk_bg = "rgba(239,68,68,0.1)"
        risk_border = "rgba(239,68,68,0.3)"
    elif high > 0:
        risk_level = "High"
        risk_color = "#f97316"
        risk_bg = "rgba(249,115,22,0.1)"
        risk_border = "rgba(249,115,22,0.3)"
    elif medium > 0:
        risk_level = "Medium"
        risk_color = "#eab308"
        risk_bg = "rgba(234,179,8,0.1)"
        risk_border = "rgba(234,179,8,0.3)"
    else:
        risk_level = "Low"
        risk_color = "#22c55e"
        risk_bg = "rgba(34,197,94,0.1)"
        risk_border = "rgba(34,197,94,0.3)"
    
    # Build severity bar chart segments
    max_val = max(total, 1)
    segments = []
    colors = ['#ef4444', '#f97316', '#eab308', '#22c55e']
    values = [critical, high, medium, low]
    
    for color, value in zip(colors, values):
        if value > 0:
            pct = (value / max_val) * 100
            segments.append(f'<div style="width: {pct}%; height: 100%; background: {color}; border-radius: 2px;"></div>')
    
    severity_bar_segments = ''.join(segments) if segments else '<div style="width: 100%; height: 100%; background: #334155; border-radius: 2px;"></div>'
    
    # Build severity cards
    severity_cards = f'''
        <div style="flex: 1; min-width: 80px; background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.3); border-radius: 12px; padding: 16px; text-align: center; box-shadow: 0 0 20px rgba(239,68,68,0.1);">
            <div style="font-size: 28px; font-weight: 700; color: #ef4444; font-family: 'JetBrains Mono', monospace;">{critical}</div>
            <div style="font-size: 11px; color: #fca5a5; margin-top: 4px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Critical</div>
        </div>
        <div style="flex: 1; min-width: 80px; background: rgba(249,115,22,0.1); border: 1px solid rgba(249,115,22,0.3); border-radius: 12px; padding: 16px; text-align: center; box-shadow: 0 0 20px rgba(249,115,22,0.1);">
            <div style="font-size: 28px; font-weight: 700; color: #f97316; font-family: 'JetBrains Mono', monospace;">{high}</div>
            <div style="font-size: 11px; color: #fdba74; margin-top: 4px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">High</div>
        </div>
        <div style="flex: 1; min-width: 80px; background: rgba(234,179,8,0.1); border: 1px solid rgba(234,179,8,0.3); border-radius: 12px; padding: 16px; text-align: center; box-shadow: 0 0 20px rgba(234,179,8,0.1);">
            <div style="font-size: 28px; font-weight: 700; color: #eab308; font-family: 'JetBrains Mono', monospace;">{medium}</div>
            <div style="font-size: 11px; color: #fde047; margin-top: 4px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Medium</div>
        </div>
        <div style="flex: 1; min-width: 80px; background: rgba(34,197,94,0.1); border: 1px solid rgba(34,197,94,0.3); border-radius: 12px; padding: 16px; text-align: center; box-shadow: 0 0 20px rgba(34,197,94,0.1);">
            <div style="font-size: 28px; font-weight: 700; color: #22c55e; font-family: 'JetBrains Mono', monospace;">{low}</div>
            <div style="font-size: 11px; color: #86efac; margin-top: 4px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Low</div>
        </div>
    '''
    
    # Build pattern rows
    top_patterns = sorted(by_pat.items(), key=lambda x: x[1], reverse=True)[:7]
    pattern_rows = ''
    for i, (pat, count) in enumerate(top_patterns):
        bg = 'rgba(0,240,255,0.03)' if i % 2 == 0 else 'transparent'
        pattern_rows += f'''<tr style="background: {bg};">
            <td style="padding: 12px 16px; font-size: 14px; color: #e2e8f0; font-weight: 500;">{pat}</td>
            <td style="padding: 12px 16px; font-size: 14px; color: #00f0ff; font-weight: 600; font-family: 'JetBrains Mono', monospace; text-align: right;">{count}</td>
        </tr>'''
    
    # Build source rows
    source_icons = {
        'mysql': '&#128450;',
        's3': '&#9729;',
        'gdrive': '&#128193;',
        'onedrive': '&#128193;',
        'sharepoint': '&#127970;',
        'postgres': '&#128024;',
        'mariadb': '&#128031;',
    }
    source_labels = {
        'mysql': 'MySQL',
        's3': 'Amazon S3',
        'gdrive': 'Google Drive',
        'onedrive': 'OneDrive',
        'sharepoint': 'SharePoint Online',
        'postgres': 'PostgreSQL',
        'mariadb': 'MariaDB',
    }
    
    source_rows = ''
    for i, (src, count) in enumerate(by_src.items()):
        bg = 'rgba(139,92,246,0.03)' if i % 2 == 0 else 'transparent'
        icon = source_icons.get(src.lower(), '&#128196;')
        label = source_labels.get(src.lower(), src.upper())
        source_rows += f'''<tr style="background: {bg};">
            <td style="padding: 12px 16px; font-size: 14px; color: #e2e8f0;">
                <span style="display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; background: rgba(139,92,246,0.1); border: 1px solid rgba(139,92,246,0.2); border-radius: 6px; font-size: 12px; color: #a78bfa;">{icon} {label}</span>
            </td>
            <td style="padding: 12px 16px; font-size: 14px; color: #00f0ff; font-weight: 600; font-family: 'JetBrains Mono', monospace; text-align: right;">{count}</td>
        </tr>'''
    
    settings_url = f"{dashboard_url}/settings"
    
    html = f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Poirot DSPM - Security Report</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');
  </style>
</head>
<body style="margin: 0; padding: 0; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0a0a0f;">
  <table role="presentation" style="width: 100%; border-collapse: collapse; background: #0a0a0f;">
    <tr>
      <td align="center" style="padding: 40px 20px;">
        
        <!-- Main Container -->
        <table role="presentation" style="width: 100%; max-width: 680px; border-collapse: collapse; background: #0a0a0f;">
          
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, rgba(0,240,255,0.1) 0%, rgba(139,92,246,0.1) 100%); border: 1px solid rgba(0,240,255,0.2); border-radius: 16px 16px 0 0; padding: 40px 30px; text-align: center; border-bottom: none;">
              <!-- Logo -->
              <table role="presentation" style="margin: 0 auto 16px;">
                <tr>
                  <td style="text-align: center; vertical-align: middle;">
                    <svg viewBox="0 0 200 200" width="56" height="56" xmlns="http://www.w3.org/2000/svg">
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
                  </td>
                  <td style="padding-left: 12px; text-align: left;">
                    <div style="font-size: 24px; font-weight: 700; color: #ffffff; letter-spacing: -0.5px;">Poirot</div>
                    <div style="font-size: 10px; color: #00f0ff; text-transform: uppercase; letter-spacing: 3px; font-weight: 600;">DSPM</div>
                  </td>
                </tr>
              </table>
              
              <div style="font-size: 13px; color: #94a3b8; margin-top: 8px; font-family: 'JetBrains Mono', monospace;">Scan Report &mdash; {fecha}</div>
              
              <!-- Risk Badge -->
              <div style="display: inline-block; margin-top: 20px; padding: 10px 20px; background: {risk_bg}; border: 1px solid {risk_border}; border-radius: 24px; color: {risk_color}; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">
                &#9679; {risk_level} Risk Detected
              </div>
            </td>
          </tr>
          
          <!-- Summary Section -->
          <tr>
            <td style="background: rgba(255,255,255,0.02); border-left: 1px solid rgba(0,240,255,0.1); border-right: 1px solid rgba(0,240,255,0.1); padding: 30px;">
              <div style="font-size: 13px; font-weight: 600; color: #00f0ff; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 20px; display: flex; align-items: center;">
                <span style="width: 4px; height: 16px; background: linear-gradient(to bottom, #00f0ff, #8b5cf6); border-radius: 2px; margin-right: 10px;"></span>
                Threat Summary
              </div>
              
              <!-- Severity Bar -->
              <div style="display: flex; height: 8px; border-radius: 4px; overflow: hidden; margin-bottom: 12px; background: rgba(255,255,255,0.05);">
                {severity_bar_segments}
              </div>
              <div style="display: flex; justify-content: center; gap: 20px; margin-bottom: 20px; flex-wrap: wrap;">
                <span style="font-size: 11px; color: #64748b;"><span style="color: #ef4444;">&#9679;</span> Critical</span>
                <span style="font-size: 11px; color: #64748b;"><span style="color: #f97316;">&#9679;</span> High</span>
                <span style="font-size: 11px; color: #64748b;"><span style="color: #eab308;">&#9679;</span> Medium</span>
                <span style="font-size: 11px; color: #64748b;"><span style="color: #22c55e;">&#9679;</span> Low</span>
              </div>
              
              <!-- Severity Cards -->
              <div style="display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; margin-bottom: 20px;">
                {severity_cards}
              </div>
              
              <!-- Total Bar -->
              <div style="display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; background: rgba(0,240,255,0.05); border: 1px solid rgba(0,240,255,0.1); border-radius: 10px;">
                <span style="font-size: 13px; color: #94a3b8;">Total Findings</span>
                <span style="font-size: 20px; font-weight: 700; color: #00f0ff; font-family: 'JetBrains Mono', monospace;">{total}</span>
              </div>
            </td>
          </tr>
          
          <!-- Patterns Section -->
          <tr>
            <td style="background: rgba(255,255,255,0.02); border-left: 1px solid rgba(0,240,255,0.1); border-right: 1px solid rgba(0,240,255,0.1); padding: 30px; border-top: 1px solid rgba(255,255,255,0.05);">
              <div style="font-size: 13px; font-weight: 600; color: #00f0ff; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 16px; display: flex; align-items: center;">
                <span style="width: 4px; height: 16px; background: linear-gradient(to bottom, #00f0ff, #8b5cf6); border-radius: 2px; margin-right: 10px;"></span>
                Detected Patterns
              </div>
              <table role="presentation" style="width: 100%; border-collapse: separate; border-spacing: 0;">
                <thead>
                  <tr>
                    <th style="text-align: left; padding: 12px 16px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; color: #64748b; border-bottom: 1px solid rgba(255,255,255,0.1);">Pattern</th>
                    <th style="text-align: right; padding: 12px 16px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; color: #64748b; border-bottom: 1px solid rgba(255,255,255,0.1);">Count</th>
                  </tr>
                </thead>
                <tbody>
                  {pattern_rows}
                </tbody>
              </table>
            </td>
          </tr>
          
          <!-- Sources Section -->
          <tr>
            <td style="background: rgba(255,255,255,0.02); border-left: 1px solid rgba(0,240,255,0.1); border-right: 1px solid rgba(0,240,255,0.1); padding: 30px; border-top: 1px solid rgba(255,255,255,0.05);">
              <div style="font-size: 13px; font-weight: 600; color: #00f0ff; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 16px; display: flex; align-items: center;">
                <span style="width: 4px; height: 16px; background: linear-gradient(to bottom, #00f0ff, #8b5cf6); border-radius: 2px; margin-right: 10px;"></span>
                Data Sources
              </div>
              <table role="presentation" style="width: 100%; border-collapse: separate; border-spacing: 0;">
                <thead>
                  <tr>
                    <th style="text-align: left; padding: 12px 16px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; color: #64748b; border-bottom: 1px solid rgba(255,255,255,0.1);">Source</th>
                    <th style="text-align: right; padding: 12px 16px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; color: #64748b; border-bottom: 1px solid rgba(255,255,255,0.1);">Findings</th>
                  </tr>
                </thead>
                <tbody>
                  {source_rows}
                </tbody>
              </table>
            </td>
          </tr>
          
          <!-- Analysis Section -->
          <tr>
            <td style="background: rgba(255,255,255,0.02); border-left: 1px solid rgba(0,240,255,0.1); border-right: 1px solid rgba(0,240,255,0.1); padding: 30px; border-top: 1px solid rgba(255,255,255,0.05);">
              <div style="font-size: 13px; font-weight: 600; color: #00f0ff; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 16px; display: flex; align-items: center;">
                <span style="width: 4px; height: 16px; background: linear-gradient(to bottom, #00f0ff, #8b5cf6); border-radius: 2px; margin-right: 10px;"></span>
                Security Analysis
              </div>
              <div style="background: linear-gradient(135deg, rgba(0,240,255,0.08) 0%, rgba(139,92,246,0.05) 100%); border-left: 3px solid #00f0ff; border-radius: 0 12px 12px 0; padding: 20px;">
                <div style="font-size: 14px; line-height: 1.8; color: #cbd5e1;">
                  {analysis_text}
                </div>
              </div>
            </td>
          </tr>
          
          <!-- Recommendations Section -->
          <tr>
            <td style="background: rgba(255,255,255,0.02); border-left: 1px solid rgba(0,240,255,0.1); border-right: 1px solid rgba(0,240,255,0.1); padding: 30px; border-top: 1px solid rgba(255,255,255,0.05);">
              <div style="font-size: 13px; font-weight: 600; color: #00f0ff; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 16px; display: flex; align-items: center;">
                <span style="width: 4px; height: 16px; background: linear-gradient(to bottom, #00f0ff, #8b5cf6); border-radius: 2px; margin-right: 10px;"></span>
                Recommendations
              </div>
              <div style="background: rgba(34,197,94,0.08); border-left: 3px solid #22c55e; border-radius: 0 12px 12px 0; padding: 20px;">
                <ul style="margin: 0; padding: 0; list-style: none;">
                  {recommendations_html}
                </ul>
              </div>
            </td>
          </tr>
          
          <!-- CTA Button -->
          <tr>
            <td style="background: rgba(255,255,255,0.02); border-left: 1px solid rgba(0,240,255,0.1); border-right: 1px solid rgba(0,240,255,0.1); padding: 30px; text-align: center; border-top: 1px solid rgba(255,255,255,0.05);">
              <a href="{dashboard_url}" style="display: inline-block; padding: 16px 32px; background: linear-gradient(135deg, #00f0ff 0%, #8b5cf6 100%); color: #0a0a0f; font-size: 14px; font-weight: 600; text-decoration: none; border-radius: 10px; box-shadow: 0 4px 20px rgba(0,240,255,0.3);">
                View Full Report &#8594;
              </a>
            </td>
          </tr>
          
          <!-- Footer -->
          <tr>
            <td style="background: rgba(255,255,255,0.02); border: 1px solid rgba(0,240,255,0.1); border-top: none; padding: 30px; text-align: center; border-radius: 0 0 16px 16px;">
              <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.6;">
                Generated by Poirot Data Security Posture Management<br>
                <a href="{dashboard_url}" style="color: #00f0ff; text-decoration: none;">Access Dashboard</a> &bull; 
                <a href="{settings_url}" style="color: #00f0ff; text-decoration: none;">Notification Settings</a>
              </p>
            </td>
          </tr>
          
        </table>
        
      </td>
    </tr>
  </table>
</body>
</html>'''
    
    return html


if __name__ == "__main__":
    # Test
    test_summary = {
        'total_findings': 12,
        'by_severity': {'CRITICAL': 1, 'HIGH': 3, 'MEDIUM': 6, 'LOW': 2},
        'by_source': {'mysql': 8, 's3': 4},
        'by_pattern': {'Email Address': 3, 'Private Key': 2, 'AWS Access Key': 2, 'Credit Card': 2, 'SSN': 1, 'JWT Token': 1, 'Bitcoin Address': 1}
    }
    
    test_analysis = """The security scan has identified <strong style="color: #00f0ff;">12 sensitive data exposures</strong> across your test environment.<br><br>
    The presence of <strong style="color: #00f0ff;">1 CRITICAL finding</strong> (Private Key in S3) requires immediate attention."""
    
    test_recommendations = '''<li style="position: relative; padding-left: 24px; margin-bottom: 12px; font-size: 14px; color: #cbd5e1; line-height: 1.6;"><span style="position: absolute; left: 0; color: #22c55e; font-weight: 700;">&#8594;</span>Immediately rotate the exposed Private Key</li>
<li style="position: relative; padding-left: 24px; margin-bottom: 12px; font-size: 14px; color: #cbd5e1; line-height: 1.6;"><span style="position: absolute; left: 0; color: #22c55e; font-weight: 700;">&#8594;</span>Implement automated secrets scanning</li>'''
    
    html = generate_dark_cyber_email_html(test_summary, test_analysis, test_recommendations)
    print(html)
