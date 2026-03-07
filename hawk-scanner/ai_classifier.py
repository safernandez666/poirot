#!/usr/bin/env python3
"""
AI-powered finding classifier for Poirot DSPM.

Uses Ollama to review low-confidence findings and provide a second opinion
on whether they are true positives or false positives.
"""

import json
import os
import urllib.request
import urllib.error

AI_TIMEOUT = 30  # seconds per finding
AI_MAX_FINDINGS = 20  # max findings to classify per scan (keeps total < 30s)


def _read_env_file(path):
    """Parse a .env file into a dict (KEY=VALUE lines, ignoring comments/blanks)."""
    # Prevent path traversal — only allow files under /app/
    real = os.path.realpath(path)
    if not real.startswith('/app/'):
        return {}
    vals = {}
    try:
        with open(real) as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith('#'):
                    continue
                if '=' in line:
                    k, v = line.split('=', 1)
                    vals[k.strip()] = v.strip().strip("'\"")
    except (OSError, IOError):
        pass
    return vals


def _get_config():
    """Read Ollama config from env/dotenv on every call so Settings changes take effect."""
    env_file = os.environ.get('ENV_FILE', '/app/.env')
    file_vals = _read_env_file(env_file)
    def _val(key, default):
        return os.environ.get(key) or file_vals.get(key) or default
    try:
        threshold = float(_val('AI_CONFIDENCE_THRESHOLD', '0.65'))
    except ValueError:
        threshold = 0.65
    return {
        'url': _val('OLLAMA_URL', 'http://ollama:11434'),
        'model': _val('OLLAMA_MODEL', 'llama3.2:3b'),
        'enabled': _val('OLLAMA_ENABLED', 'false').lower() == 'true',
        'threshold': threshold,
    }


def is_available(cfg=None):
    """Check if Ollama is enabled and reachable."""
    if cfg is None:
        cfg = _get_config()
    if not cfg['enabled']:
        return False
    try:
        req = urllib.request.Request(f"{cfg['url']}/api/tags", method='GET')
        resp = urllib.request.urlopen(req, timeout=5)
        return resp.status == 200
    except Exception:
        return False


def classify_finding(finding, cfg=None):
    """
    Send a finding to Ollama for AI classification.

    Returns dict with:
        verdict: 'true_positive' | 'false_positive' | 'uncertain'
        reason: str explanation
        model: str model used
        ai_confidence: float adjusted confidence

    Returns None if classification fails or Ollama is unavailable.
    """
    if cfg is None:
        cfg = _get_config()
    pattern_name = finding.get('pattern_name', 'Unknown')
    matches = finding.get('matches', [])
    sample_text = finding.get('sample_text', '')
    data_source = finding.get('data_source', 'unknown')
    location = finding.get('location', '')
    severity = finding.get('severity', 'MEDIUM')
    confidence = finding.get('confidence', 0.5)

    # Build context string
    context_parts = [f"Source: {data_source}"]
    if finding.get('column'):
        context_parts.append(f"Column: {finding['column']}")
    if finding.get('table'):
        context_parts.append(f"Table: {finding['table']}")
    if finding.get('file_path'):
        context_parts.append(f"File: {finding['file_path']}")
    if finding.get('topic'):
        context_parts.append(f"Topic: {finding['topic']}")
    context_str = ', '.join(context_parts)

    prompt = f"""You are a data security analyst reviewing a potential sensitive data finding from an automated scanner.

Pattern: {pattern_name}
Severity: {severity}
Current confidence: {confidence}
Matched values: {', '.join(str(m) for m in matches[:3])}
Context: {context_str}
Sample text: {sample_text[:300]}

Analyze this finding and respond in EXACTLY this JSON format (no markdown, no extra text):
{{"verdict": "true_positive" or "false_positive" or "uncertain", "reason": "brief explanation", "ai_confidence": 0.0 to 1.0}}

Consider:
- Is the matched value realistic for this pattern type?
- Does the context (column name, file path) suggest this is real sensitive data?
- Could this be test data, placeholder, or coincidental match?"""

    try:
        payload = json.dumps({
            'model': cfg['model'],
            'prompt': prompt,
            'stream': False,
            'options': {
                'temperature': 0.1,
                'num_predict': 200,
            }
        }).encode('utf-8')

        req = urllib.request.Request(
            f"{cfg['url']}/api/generate",
            data=payload,
            headers={'Content-Type': 'application/json'},
            method='POST',
        )
        resp = urllib.request.urlopen(req, timeout=AI_TIMEOUT)
        result = json.loads(resp.read().decode('utf-8'))
        response_text = result.get('response', '').strip()

        # Parse JSON from response
        parsed = _parse_response(response_text)
        if parsed:
            parsed['model'] = cfg['model']
            return parsed

    except urllib.error.URLError as e:
        print(f"  [ai] Ollama connection error: {e.reason}")
    except json.JSONDecodeError:
        print(f"  [ai] Failed to parse Ollama response")
    except Exception as e:
        print(f"  [ai] Error classifying finding: {e}")

    return None


def _parse_response(text):
    """Parse the AI response, extracting JSON even if wrapped in extra text."""
    # Try direct JSON parse first
    try:
        data = json.loads(text)
        return _validate_response(data)
    except json.JSONDecodeError:
        pass

    # Try to find JSON object in response text
    start = text.find('{')
    end = text.rfind('}')
    if start != -1 and end != -1 and end > start:
        try:
            data = json.loads(text[start:end + 1])
            return _validate_response(data)
        except json.JSONDecodeError:
            pass

    return None


def _validate_response(data):
    """Validate and normalize the parsed response."""
    verdict = data.get('verdict', '').lower().strip()
    if verdict not in ('true_positive', 'false_positive', 'uncertain'):
        verdict = 'uncertain'

    ai_confidence = data.get('ai_confidence', 0.5)
    try:
        ai_confidence = float(ai_confidence)
        ai_confidence = min(1.0, max(0.0, ai_confidence))
    except (ValueError, TypeError):
        ai_confidence = 0.5

    return {
        'verdict': verdict,
        'reason': str(data.get('reason', ''))[:500],
        'ai_confidence': round(ai_confidence, 2),
    }


def classify_findings(findings):
    """
    Classify a batch of low-confidence findings using Ollama.

    Modifies findings in-place: adds 'ai_review' dict and adjusts 'confidence'.
    Only processes findings below AI_CONFIDENCE_THRESHOLD.
    Skips silently if Ollama is not available.

    Returns count of findings classified.
    """
    cfg = _get_config()

    if not cfg['enabled']:
        return 0

    if not is_available(cfg):
        print("  [ai] Ollama not available, skipping AI classification")
        return 0

    # Filter low-confidence findings
    to_classify = [
        f for f in findings
        if f.get('confidence', 0.5) < cfg['threshold']
    ]

    if not to_classify:
        print("  [ai] No low-confidence findings to classify")
        return 0

    # Limit to avoid timeout
    if len(to_classify) > AI_MAX_FINDINGS:
        # Prioritize lowest confidence first
        to_classify.sort(key=lambda f: f.get('confidence', 0.5))
        to_classify = to_classify[:AI_MAX_FINDINGS]
        print(f"  [ai] Limiting to {AI_MAX_FINDINGS} findings (of {len([f for f in findings if f.get('confidence', 0.5) < cfg['threshold']])} low-confidence)")

    print(f"  [ai] Classifying {len(to_classify)} findings with {cfg['model']}...")
    classified = 0

    for finding in to_classify:
        result = classify_finding(finding, cfg)
        if result is None:
            continue

        finding['ai_review'] = {
            'verdict': result['verdict'],
            'reason': result['reason'],
            'model': result['model'],
        }

        # Adjust confidence based on AI verdict
        if result['verdict'] == 'false_positive':
            finding['confidence'] = round(min(finding.get('confidence', 0.5), 0.2), 2)
        elif result['verdict'] == 'true_positive':
            finding['confidence'] = round(min(1.0, finding.get('confidence', 0.5) + 0.1), 2)
        # 'uncertain' — leave confidence as-is

        classified += 1
        print(f"    {finding.get('pattern_name')}: {result['verdict']} ({result['reason'][:80]})")

    print(f"  [ai] Classified {classified}/{len(to_classify)} findings")
    return classified
