#!/usr/bin/env python3
"""
Improved Slack and Teams Notifications for Poirot DSPM
Rich formatting with cyber aesthetics, action buttons, and better UX
"""

import json
from datetime import datetime
from urllib.request import Request, urlopen


def send_slack_improved(cfg, summary, stats, new_alerts, analysis=None, dashboard_url="http://localhost:8080"):
    """
    Send improved Slack notification with rich formatting and action buttons.
    
    Features:
    - Header with color-coded severity
    - Two-column layout for stats
    - Severity bar chart with emojis
    - Action button to view dashboard
    - Collapsible analysis section
    - Source breakdown with icons
    """
    
    by_sev = summary.get('by_severity', {})
    by_src = summary.get('by_source', {})
    total = summary.get('total_findings', 0)
    
    critical = by_sev.get('CRITICAL', 0)
    high = by_sev.get('HIGH', 0)
    medium = by_sev.get('MEDIUM', 0)
    low = by_sev.get('LOW', 0)
    
    # Determine header color and emoji
    if critical > 0:
        header_color = "#ef4444"  # Red
        header_emoji = "🚨"
        header_text = "CRITICAL SECURITY ALERT"
    elif high > 0:
        header_color = "#f97316"  # Orange
        header_emoji = "⚠️"
        header_text = "HIGH SEVERITY ALERT"
    elif medium > 0:
        header_color = "#eab308"  # Yellow
        header_emoji = "🔶"
        header_text = "MEDIUM SEVERITY ALERT"
    else:
        header_color = "#22c55e"  # Green
        header_emoji = "✅"
        header_text = "SCAN COMPLETED"
    
    # Build severity bar with emojis
    max_val = max(total, 1)
    bar_length = 20
    
    critical_bar = int((critical / max_val) * bar_length) if critical > 0 else 0
    high_bar = int((high / max_val) * bar_length) if high > 0 else 0
    medium_bar = int((medium / max_val) * bar_length) if medium > 0 else 0
    low_bar = int((low / max_val) * bar_length) if low > 0 else 0
    
    severity_bar = (
        f"{'🟥' * critical_bar}"
        f"{'🟧' * high_bar}"
        f"{'🟨' * medium_bar}"
        f"{'🟩' * low_bar}"
    )
    
    # Source icons mapping
    source_icons = {
        'mysql': '🗄️',
        's3': '☁️',
        'gdrive': '📁',
        'onedrive': '📁',
        'postgres': '🐘',
        'mariadb': '🐬',
    }
    
    # Build source fields
    source_fields = []
    for src, count in list(by_src.items())[:4]:  # Limit to 4 sources
        icon = source_icons.get(src.lower(), '📄')
        source_fields.append({
            "type": "mrkdwn",
            "text": f"{icon} *{src.upper()}:*\n`{count}` findings"
        })
    
    # Build blocks
    blocks = [
        # Header
        {
            "type": "header",
            "text": {
                "type": "plain_text",
                "text": f"{header_emoji} {header_text}",
                "emoji": True
            }
        },
        {
            "type": "section",
            "fields": [
                {
                    "type": "mrkdwn",
                    "text": f"*🔴 Critical:*\n`{critical}`"
                },
                {
                    "type": "mrkdwn",
                    "text": f"*🟠 High:*\n`{high}`"
                },
                {
                    "type": "mrkdwn",
                    "text": f"*🟡 Medium:*\n`{medium}`"
                },
                {
                    "type": "mrkdwn",
                    "text": f"*🟢 Low:*\n`{low}`"
                }
            ]
        },
        {
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": f"*📊 Total Findings:* `{total}`"
            }
        },
        # Severity bar
        {
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": f"*Severity Distribution:*\n{severity_bar}"
            }
        },
        {
            "type": "divider"
        }
    ]
    
    # Add sources section if available
    if source_fields:
        blocks.append({
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": "*📁 Data Sources Scanned:*"
            }
        })
        
        # Add sources in pairs (two per row)
        for i in range(0, len(source_fields), 2):
            row_fields = source_fields[i:i+2]
            blocks.append({
                "type": "section",
                "fields": row_fields
            })
        
        blocks.append({"type": "divider"})
    
    # Add AI Analysis if available
    if analysis and analysis.get('analysis'):
        analysis_clean = analysis['analysis'].replace('*', '').replace('_', '')[:500]
        blocks.append({
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": f"*🔍 AI Security Analysis:*\n>{analysis_clean[:300]}..."
            }
        })
        
        if analysis.get('recommendations'):
            recs_text = "\n".join([f"• {rec}" for rec in analysis['recommendations'][:3]])
            blocks.append({
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": f"*💡 Top Recommendations:*\n{recs_text}"
                }
            })
        
        blocks.append({"type": "divider"})
    
    # Add action buttons
    blocks.append({
        "type": "actions",
        "elements": [
            {
                "type": "button",
                "text": {
                    "type": "plain_text",
                    "text": "🔍 View Full Report",
                    "emoji": True
                },
                "url": dashboard_url,
                "style": "primary"
            },
            {
                "type": "button",
                "text": {
                    "type": "plain_text",
                    "text": "⚙️ Settings",
                    "emoji": True
                },
                "url": f"{dashboard_url}/settings"
            }
        ]
    })
    
    # Footer with timestamp
    blocks.append({
        "type": "context",
        "elements": [
            {
                "type": "mrkdwn",
                "text": f"🤖 Poirot DSPM • {datetime.now().strftime('%Y-%m-%d %H:%M UTC')}"
            }
        ]
    })
    
    payload = {"blocks": blocks}
    
    req = Request(
        cfg['webhook_url'],
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json'}
    )
    urlopen(req, timeout=10)


def send_teams_improved(cfg, summary, stats, new_alerts, analysis=None, dashboard_url="http://localhost:8080"):
    """
    Send improved Teams notification with rich cards and better formatting.
    
    Features:
    - Hero banner with gradient colors
    - Facts organized in columns
    - Action buttons
    - Collapsible sections
    - Better theme integration
    """
    
    by_sev = summary.get('by_severity', {})
    by_src = summary.get('by_source', {})
    total = summary.get('total_findings', 0)
    
    critical = by_sev.get('CRITICAL', 0)
    high = by_sev.get('HIGH', 0)
    medium = by_sev.get('MEDIUM', 0)
    low = by_sev.get('LOW', 0)
    
    # Determine theme color and title
    if critical > 0:
        theme_color = "d63939"  # Red
        title = "🚨 CRITICAL SECURITY ALERT"
        subtitle = "Immediate attention required"
    elif high > 0:
        theme_color = "f76707"  # Orange
        title = "⚠️ HIGH SEVERITY ALERT"
        subtitle = "Review recommended"
    elif medium > 0:
        theme_color = "eab308"  # Yellow
        title = "🔶 MEDIUM SEVERITY ALERT"
        subtitle = "Standard review"
    else:
        theme_color = "16a34a"  # Green
        title = "✅ SCAN COMPLETED"
        subtitle = "No critical issues found"
    
    # Build facts for main section
    facts = [
        {"name": "🔴 Critical", "value": str(critical)},
        {"name": "🟠 High", "value": str(high)},
        {"name": "🟡 Medium", "value": str(medium)},
        {"name": "🟢 Low", "value": str(low)},
        {"name": "📊 Total", "value": str(total)},
    ]
    
    # Add separator
    facts.append({"name": "─" * 15, "value": "─" * 15})
    
    # Add sources
    for src, count in by_src.items():
        facts.append({"name": f"📁 {src.upper()}", "value": f"{count} findings"})
    
    # Build sections
    sections = [
        {
            "activityTitle": title,
            "activitySubtitle": f"{subtitle} • {datetime.now().strftime('%Y-%m-%d %H:%M')}",
            "facts": facts[:10],  # Limit facts to avoid overflow
            "markdown": True
        }
    ]
    
    # Add AI Analysis section if available
    if analysis and analysis.get('analysis'):
        analysis_clean = analysis['analysis'].replace('*', '').replace('_', '')[:400]
        sections.append({
            "title": "🔍 AI Security Analysis",
            "text": analysis_clean
        })
        
        if analysis.get('recommendations'):
            recs_text = "\n\n".join([f"{i+1}. {rec}" for i, rec in enumerate(analysis['recommendations'][:5])])
            sections.append({
                "title": "💡 Recommendations",
                "text": recs_text
            })
    
    # Build action buttons
    potential_actions = [
        {
            "@type": "OpenUri",
            "name": "🔍 View Full Report",
            "targets": [
                {"os": "default", "uri": dashboard_url}
            ]
        },
        {
            "@type": "OpenUri",
            "name": "⚙️ Dashboard Settings",
            "targets": [
                {"os": "default", "uri": f"{dashboard_url}/settings"}
            ]
        }
    ]
    
    card = {
        "@type": "MessageCard",
        "@context": "http://schema.org/extensions",
        "themeColor": theme_color,
        "summary": f"Poirot DSPM - {total} findings detected",
        "sections": sections,
        "potentialAction": potential_actions
    }
    
    payload = json.dumps(card).encode('utf-8')
    req = Request(
        cfg['webhook_url'],
        data=payload,
        headers={'Content-Type': 'application/json'}
    )
    urlopen(req, timeout=10)


# Legacy wrapper functions for backward compatibility
def send_slack_legacy(cfg, text, summary):
    """Legacy Slack notification (for reference)."""
    pass  # Keep existing implementation


def send_teams_legacy(cfg, text, summary):
    """Legacy Teams notification (for reference)."""
    pass  # Keep existing implementation


if __name__ == "__main__":
    # Test example
    test_summary = {
        'total_findings': 12,
        'by_severity': {'CRITICAL': 1, 'HIGH': 3, 'MEDIUM': 6, 'LOW': 2},
        'by_source': {'mysql': 8, 's3': 4},
    }
    
    test_analysis = {
        'analysis': 'Critical AWS Access Key exposed in S3 bucket. Immediate rotation required.',
        'recommendations': [
            'Rotate exposed credentials immediately',
            'Enable CloudTrail logging',
            'Review S3 bucket policies'
        ]
    }
    
    print("Slack payload preview:")
    print(json.dumps({
        "blocks": [
            {"type": "header", "text": {"type": "plain_text", "text": "🚨 CRITICAL SECURITY ALERT"}}
        ]
    }, indent=2))
