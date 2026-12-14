#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import subprocess
import shutil
import json
import os
import sys
import yaml
import re as regex_module
import argparse
import threading
import queue
import signal
import tempfile
from datetime import datetime
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from severity_classifier import reclassify_findings, get_critical_findings
from alert_manager import AlertManager
from notification_manager import NotificationManager
from scanner_state import scanner_state, check_stop_on_each_iteration
from log_sanitizer import sanitize, mask_match, redact_finding

ALERTS_DIR = os.environ.get("POIROT_RESULTS_DIR", "/app/alerts")
RESULTS_DIR = ALERTS_DIR
# Scan result files (redacted) kept on disk: older runs are pruned
RESULTS_KEEP_RUNS = int(os.environ.get("RESULTS_KEEP_RUNS", "10"))

os.makedirs(ALERTS_DIR, exist_ok=True)
timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

# Parse arguments
parser = argparse.ArgumentParser(description='Poirot DSPM Scanner')
parser.add_argument('--sources', type=str, help='Comma-separated list of source types to scan (e.g., mysql,s3)')
parser.add_argument('--selected-sources', type=str, help='JSON dict mapping source types to selected instance names: {"mysql":["prod"],"s3":["bucket1"]}')
parser.add_argument('--events', action='store_true', help='Emit structured JSON events to stdout (prefixed with EVENT:)')
parser.add_argument('--scan-id', type=str, help='Scan ID for tracking')
args = parser.parse_args()

# Emit mode
EMIT_EVENTS = args.events
_scan_start_time = datetime.now()


def emit_event(event_dict):
    """Emit a structured JSON event to stdout (prefixed with EVENT: for API detection)."""
    if EMIT_EVENTS:
        print(f"EVENT:{json.dumps(event_dict)}", flush=True)


def expand_env_vars(text):
    """
    Expand ${VAR:-default} and ${VAR} patterns in text using os.environ.
    Supports: ${VAR}, ${VAR:-default}, ${VAR-default}
    """
    def replacer(match):
        var_name = match.group(1)
        default = match.group(2)  # None if no :- present
        value = os.environ.get(var_name)
        if value is not None:
            return value
        if default is not None:
            return default
        return match.group(0)  # leave unchanged if not found and no default

    pattern = regex_module.compile(r'\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-?([^}]*))?\}')
    return pattern.sub(replacer, text)


def _load_source_env_files(sources_dir='/app/sources'):
    """
    Load SOURCE_* variables from .env files in the sources directory.
    These files are written by profile-gated setup services (e.g. oracle-setup).
    Returns dict of {key: value} pairs.
    """
    extra_vars = {}
    if not os.path.isdir(sources_dir):
        return extra_vars
    import glob
    for env_file in sorted(glob.glob(os.path.join(sources_dir, '*.env'))):
        try:
            with open(env_file, 'r') as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith('#') or '=' not in line:
                        continue
                    key, value = line.split('=', 1)
                    key = key.strip()
                    value = value.strip()
                    if key.startswith('SOURCE_'):
                        extra_vars[key] = value
        except Exception as e:
            print(f"[env] Warning: Could not read {env_file}: {e}")
    return extra_vars


def load_sources_from_env():
    """
    Read all SOURCE_{TYPE}_{NAME} env vars and return as {type: {name: config}} dict.
    Also reads from /app/sources/*.env files (written by profile-gated services).
    Format: SOURCE_MYSQL_POC_MYSQL={"host":"...","port":3306,...}
    """
    sources = {}
    prefix = 'SOURCE_'
    known_types = ['MYSQL', 'S3', 'GDRIVE', 'ONEDRIVE', 'KAFKA', 'ORACLE']

    # Merge env vars from OS environment + source config files
    all_vars = {k: v for k, v in os.environ.items() if k.startswith(prefix)}
    all_vars.update(_load_source_env_files())

    for key, value in sorted(all_vars.items()):
        if not key.startswith(prefix):
            continue
        remainder = key[len(prefix):]
        source_type = None
        source_name = None
        for t in known_types:
            if remainder.startswith(t + '_') or remainder == t:
                source_type = t.lower()
                source_name = remainder[len(t):].lstrip('_').lower()
                if not source_name:
                    source_name = t.lower()
                break
        if not source_type:
            continue
        try:
            config = json.loads(value)
        except (json.JSONDecodeError, ValueError):
            print(f"[env] Warning: Could not parse {key} as JSON, skipping")
            continue
        if source_type not in sources:
            sources[source_type] = {}
        sources[source_type][source_name] = config

    return sources


def load_expanded_config(input_file="connection.yml"):
    """
    Load connection.yml, expand env vars, and inject sources from SOURCE_* env vars.
    Returns the expanded config dict.
    """
    with open(input_file, 'r') as f:
        raw_text = f.read()

    # Expand ${VAR:-default} patterns
    expanded_text = expand_env_vars(raw_text)
    config = yaml.safe_load(expanded_text) or {}

    # Override sources section from env vars
    env_sources = load_sources_from_env()
    if env_sources:
        config['sources'] = env_sources
    elif not config.get('sources'):
        config['sources'] = {}

    return config


def _write_private_yaml(data, prefix):
    """Dump data to a new 0600 temp file (unpredictable name) and return its path.

    These files can hold source credentials and notification secrets, so they
    must not be world-readable or live at fixed /tmp paths. Callers delete
    them with _remove_quietly() once the consumer has read them.
    """
    fd, path = tempfile.mkstemp(prefix=prefix, suffix=".yml")  # mode 0600
    with os.fdopen(fd, 'w') as f:
        yaml.dump(data, f, default_flow_style=False, allow_unicode=True)
    return path


def _remove_quietly(path):
    try:
        os.remove(path)
    except OSError:
        pass


def prepare_fingerprint_for_scanner(input_file="fingerprint.yml"):
    """Convierte el fingerprint con metadata a formato compatible con hawk_scanner"""
    with open(input_file, 'r') as f:
        data = yaml.safe_load(f)

    compatible_patterns = {}
    for name, config in data.items():
        if isinstance(config, dict) and 'regex' in config:
            compatible_patterns[name] = config['regex']
        elif isinstance(config, str):
            compatible_patterns[name] = config

    return _write_private_yaml(compatible_patterns, "fingerprint_compat_")


def prepare_expanded_connection(config=None):
    """
    Write the fully expanded config (with env vars resolved) to a private temp
    file and return its path; the caller must delete it after reading.
    Used by NotificationManager so it gets actual values, not ${VAR:-default} placeholders.
    """
    if config is None:
        config = load_expanded_config()
    return _write_private_yaml(config, "connection_expanded_")


def get_selected_sources(expanded_config, source_type, selected_dict=None):
    """
    Filtra los sources por tipo y por selección del usuario.
    
    Args:
        expanded_config: Configuración expandida
        source_type: Tipo de source (mysql, s3, kafka, etc)
        selected_dict: Dict opcional {source_type: [nombre1, nombre2]} con los seleccionados
    
    Returns:
        Dict con los sources a escanear para este tipo
    """
    all_sources = (expanded_config or {}).get('sources', {}).get(source_type, {})
    
    # Si no hay filtro de selección, retornar todos
    if not selected_dict or source_type not in selected_dict:
        return all_sources
    
    # Filtrar solo los seleccionados
    selected_names = selected_dict[source_type]
    if not selected_names:
        return all_sources
    
    filtered = {name: cfg for name, cfg in all_sources.items() if name in selected_names}
    return filtered


def run_scan(source_type, output_file, expanded_config=None, selected_sources=None):
    """
    Ejecuta el scan para un tipo de source.
    
    Args:
        source_type: Tipo de source (mysql, s3, kafka, etc)
        output_file: Archivo de salida para resultados
        expanded_config: Configuración expandida
        selected_sources: Dict opcional {source_type: [nombre1, nombre2]} con seleccionados
    """
    # Chequear si se solicitó detener antes de empezar
    if scanner_state.is_stop_requested():
        print(f"🛑 Skipping {source_type} - stop requested")
        return False
    
    # Actualizar estado
    scanner_state.set_current_source(source_type)
    print(f"🔍 Scanning {source_type}...")
    
    # Native scanners (S3, Kafka) receive the ORIGINAL fingerprint.yml so they can
    # read per-pattern severity. The compat file strips severity (hawk_scanner CLI
    # doesn't support it), causing all native-scanner findings to default to MEDIUM.
    ORIGINAL_FINGERPRINT = os.environ.get('FINGERPRINT_PATH', 'fingerprint.yml')
    
    # Obtener los sources seleccionados para este tipo
    sources_to_scan = get_selected_sources(expanded_config, source_type, selected_sources)
    
    if not sources_to_scan:
        print(f"⚠️  No {source_type} sources configured or selected")
        # Escribir archivo vacío
        with open(output_file, 'w') as f:
            json.dump([], f, indent=2)
        return True
    
    print(f"   Sources to scan: {list(sources_to_scan.keys())}")

    # S3: handled natively in Python (hawk_scanner s3 doesn't support endpoint_url)
    if source_type == 's3':
        from s3_scanner import execute as s3_execute
        all_findings = []
        for src_name, cfg in check_stop_on_each_iteration(sources_to_scan.items(), source_type):
            if scanner_state.check_stop():
                print(f"🛑 S3 scan stopped after {src_name}")
                break
            emit_event({'type': 'scan_source', 'source': f's3:{src_name}', 'timestamp': datetime.now().isoformat()})
            try:
                findings = s3_execute(cfg, ORIGINAL_FINGERPRINT, None, source_name=src_name, event_callback=emit_event)
                all_findings.extend(findings)
                scanner_state.complete_source(f"s3:{src_name}", len(findings))
            except Exception as e:
                print(f"  [s3] Error scanning {src_name}: {sanitize(str(e))}")
        with open(output_file, 'w') as f:
            json.dump(all_findings, f, indent=2)
        print(f"✅ s3 completed: {len(all_findings)} findings")
        return True

    # Kafka: handled natively in Python (no hawk_scanner subprocess)
    if source_type == 'kafka':
        from kafka_scanner import execute as kafka_execute
        all_findings = []
        for src_name, cfg in check_stop_on_each_iteration(sources_to_scan.items(), source_type):
            if scanner_state.check_stop():
                print(f"🛑 Kafka scan stopped after {src_name}")
                break
            emit_event({'type': 'scan_source', 'source': f'kafka:{src_name}', 'timestamp': datetime.now().isoformat()})
            try:
                findings = kafka_execute(cfg, ORIGINAL_FINGERPRINT, None, source_name=src_name, event_callback=emit_event)
                all_findings.extend(findings)
                scanner_state.complete_source(f"kafka:{src_name}", len(findings))
            except Exception as e:
                print(f"  [kafka] Error scanning {src_name}: {sanitize(str(e))}")
        with open(output_file, 'w') as f:
            json.dump(all_findings, f, indent=2)
        print(f"✅ kafka completed: {len(all_findings)} findings")
        return True

    # Oracle: handled natively in Python
    if source_type == 'oracle':
        from oracle_scanner import execute as oracle_execute
        all_findings = []
        for src_name, cfg in check_stop_on_each_iteration(sources_to_scan.items(), source_type):
            if scanner_state.check_stop():
                print(f"🛑 Oracle scan stopped after {src_name}")
                break
            emit_event({'type': 'scan_source', 'source': f'oracle:{src_name}', 'timestamp': datetime.now().isoformat()})
            try:
                findings = oracle_execute(cfg, ORIGINAL_FINGERPRINT, None, source_name=src_name, event_callback=emit_event)
                all_findings.extend(findings)
                scanner_state.complete_source(f"oracle:{src_name}", len(findings))
            except Exception as e:
                print(f"  [oracle] Error scanning {src_name}: {sanitize(str(e))}")
        with open(output_file, 'w') as f:
            json.dump(all_findings, f, indent=2)
        print(f"✅ oracle completed: {len(all_findings)} findings")
        return True

    # MySQL / MariaDB: handled natively in Python (pymysql, no hawk_scanner CLI needed)
    if source_type == 'mysql':
        from mysql_scanner import execute as mysql_execute
        all_findings = []
        for src_name, cfg in check_stop_on_each_iteration(sources_to_scan.items(), source_type):
            if scanner_state.check_stop():
                print(f"🛑 MySQL scan stopped after {src_name}")
                break
            emit_event({'type': 'scan_source', 'source': f'mysql:{src_name}', 'timestamp': datetime.now().isoformat()})
            try:
                findings = mysql_execute(cfg, ORIGINAL_FINGERPRINT, None, source_name=src_name, event_callback=emit_event)
                all_findings.extend(findings)
                scanner_state.complete_source(f"mysql:{src_name}", len(findings))
            except Exception as e:
                print(f"  [mysql] Error scanning {src_name}: {sanitize(str(e))}")
        with open(output_file, 'w') as f:
            json.dump(all_findings, f, indent=2)
        print(f"✅ mysql completed: {len(all_findings)} findings")
        return True

    # MSSQL / SQL Server: handled natively in Python (pymssql)
    if source_type == 'mssql':
        from mssql_scanner import execute as mssql_execute
        all_findings = []
        for src_name, cfg in check_stop_on_each_iteration(sources_to_scan.items(), source_type):
            if scanner_state.check_stop():
                print(f"🛑 MSSQL scan stopped after {src_name}")
                break
            emit_event({'type': 'scan_source', 'source': f'mssql:{src_name}', 'timestamp': datetime.now().isoformat()})
            try:
                findings = mssql_execute(cfg, ORIGINAL_FINGERPRINT, None, source_name=src_name, event_callback=emit_event)
                all_findings.extend(findings)
                scanner_state.complete_source(f"mssql:{src_name}", len(findings))
            except Exception as e:
                print(f"  [mssql] Error scanning {src_name}: {sanitize(str(e))}")
        with open(output_file, 'w') as f:
            json.dump(all_findings, f, indent=2)
        print(f"✅ mssql completed: {len(all_findings)} findings")
        return True

    # Para otros tipos usar hawk_scanner CLI
    emit_event({"type": "scan_source", "source": source_type, "timestamp": datetime.now().isoformat()})

    # Prepare compatible files for hawk_scanner - pero solo con los sources seleccionados
    compat_fingerprint = prepare_fingerprint_for_scanner()
    
    # Crear connection file temporal solo con los sources seleccionados
    # Coerce port to int — the UI may have stored it as a string
    coerced_sources = {}
    for sname, scfg in sources_to_scan.items():
        scfg = dict(scfg)
        if 'port' in scfg:
            try:
                scfg['port'] = int(scfg['port'])
            except (ValueError, TypeError):
                pass
        coerced_sources[sname] = scfg

    if shutil.which("hawk_scanner") is None:
        _remove_quietly(compat_fingerprint)
        print(f"❌ {source_type}: the hawk_scanner CLI is not installed in this image. "
              f"{source_type} sources need the scanner container (SCANNER_MODE=docker).")
        return False

    temp_connection = _write_private_yaml({'sources': {source_type: coerced_sources}},
                                          f"connection_compat_{source_type}_")

    cmd = [
        "hawk_scanner",
        source_type,
        "--connection", temp_connection,
        "--fingerprint", compat_fingerprint,
        "--json", output_file
    ]

    try:
        result = subprocess.run(cmd, capture_output=True, text=True)
        if scanner_state.check_stop():
            print(f"🛑 {source_type} scan was stopped")
            return False
        if result.returncode == 0:
            # Contar findings
            try:
                with open(output_file, 'r') as f:
                    findings = json.load(f)
                    count = len(findings) if isinstance(findings, list) else sum(len(v) for v in findings.values())
                    scanner_state.complete_source(source_type, count)
            except:
                scanner_state.complete_source(source_type, 0)
            print(f"✅ {source_type} completed: {output_file}")
            return True
        else:
            print(f"❌ Error in {source_type}:")
            print(result.stderr)
            return False
    except Exception as e:
        print(f"❌ Exception in {source_type}: {sanitize(str(e))}")
        return False
    finally:
        _remove_quietly(temp_connection)
        _remove_quietly(compat_fingerprint)


def _write_redacted_json(path, data):
    """Write scan results to disk with matched values masked (never raw)."""
    if isinstance(data, list):
        data = [redact_finding(f) for f in data]
    with open(path, 'w') as f:
        json.dump(data, f, indent=2, default=str)


def _prune_old_results(keep=None):
    """Keep only the newest `keep` runs of consolidated/summary files."""
    keep = RESULTS_KEEP_RUNS if keep is None else keep
    for prefix in ('consolidated_', 'summary_'):
        try:
            files = sorted(
                (f for f in os.listdir(RESULTS_DIR) if f.startswith(prefix) and f.endswith('.json')),
                reverse=True,
            )
        except OSError:
            return
        for old in files[keep:]:
            try:
                os.remove(os.path.join(RESULTS_DIR, old))
            except OSError:
                pass


def consolidate_results(source_files, output_file):
    """Consolidate results from all scanned sources into a single file."""
    all_results = []

    for _source_type, source_file in source_files.items():
        if not os.path.exists(source_file):
            continue
        with open(source_file, 'r') as f:
            data = json.load(f)
            if isinstance(data, dict):
                for _key, findings in data.items():
                    if isinstance(findings, list):
                        all_results.extend(findings)
            elif isinstance(data, list):
                all_results.extend(data)
        # Per-source files hold raw matched values; they're only an
        # intermediate step, so remove them once consolidated.
        try:
            os.remove(source_file)
        except OSError:
            pass

    all_results = reclassify_findings(all_results)

    _write_redacted_json(output_file, all_results)

    print(f"📊 Consolidated results: {len(all_results)} findings")
    return all_results


def display_findings(results):
    """Display detected findings"""
    if not results:
        print("\n✅ No security findings detected")
        return

    print(f"\n{'='*70}")
    print("🔍 FINDINGS DETECTED")
    print(f"{'='*70}")

    by_severity = {}
    for r in results:
        severity = r.get('severity', 'Unknown')
        if severity not in by_severity:
            by_severity[severity] = []
        by_severity[severity].append(r)

    severity_order = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'Unknown']
    severity_icons = {
        'CRITICAL': '🔴',
        'HIGH': '🟠',
        'MEDIUM': '🟡',
        'LOW': '🟢',
        'Unknown': '⚪'
    }

    for severity in severity_order:
        if severity not in by_severity:
            continue

        findings = by_severity[severity]
        icon = severity_icons.get(severity, '⚪')

        print(f"\n{icon} {severity} - {len(findings)} findings")
        print("-" * 70)

        max_display = len(findings) if severity == 'CRITICAL' else min(5, len(findings))

        for i, finding in enumerate(findings[:max_display], 1):
            print(f"\n  [{i}] {finding.get('pattern_name', 'Unknown Pattern')}")
            print(f"      Source: {finding.get('data_source', 'unknown')}")

            if finding.get('data_source') == 'mysql':
                print(f"      Database: {finding.get('database', 'N/A')}")
                print(f"      Table: {finding.get('table', 'N/A')}")
                print(f"      Column: {finding.get('column', 'N/A')}")
            elif finding.get('data_source') == 's3':
                print(f"      Bucket: {finding.get('bucket', 'N/A')}")
                print(f"      File: {finding.get('file_path', 'N/A')}")
            elif finding.get('data_source') in ('gdrive', 'onedrive'):
                print(f"      File: {finding.get('file_name', 'N/A')}")
                print(f"      Path: {finding.get('file_path', 'N/A')}")
            elif finding.get('data_source') == 'kafka':
                print(f"      Topic: {finding.get('topic')}  Partition: {finding.get('partition')}  Offset: {finding.get('offset')}")
            elif finding.get('data_source') == 'oracle':
                print(f"      Schema: {finding.get('schema', 'N/A')}")
                print(f"      Table: {finding.get('table', 'N/A')}")
                print(f"      Column: {finding.get('column', 'N/A')}")
            elif finding.get('data_source') == 'mssql':
                print(f"      Database: {finding.get('database', 'N/A')}")
                print(f"      Schema: {finding.get('schema', 'N/A')}")
                print(f"      Table: {finding.get('table', 'N/A')}")
                print(f"      Column: {finding.get('column', 'N/A')}")

            matches = finding.get('matches', [])
            if matches:
                match_preview = matches[:3]
                print(f"      Matches: {', '.join(mask_match(m) for m in match_preview)}")
                if len(matches) > 3:
                    print(f"      ... and {len(matches) - 3} more")

        if len(findings) > max_display:
            print(f"\n  ... and {len(findings) - max_display} more {severity} findings")


def generate_final_summary(results, output_file, tracking_stats, cases_created, thehive_available):
    """Generate consolidated final summary"""
    valid_results = [r for r in results if isinstance(r, dict) and 'pattern_name' in r]

    summary = {
        "scan_date": datetime.now().isoformat(),
        "total_findings": len(valid_results),
        "by_severity": dict(Counter([r.get('severity', 'unknown') for r in valid_results])),
        "by_pattern": dict(Counter([r.get('pattern_name', 'unknown') for r in valid_results])),
        "by_source": dict(Counter([r.get('data_source', 'unknown') for r in valid_results])),
        "findings": valid_results
    }

    _write_redacted_json(output_file, {**summary, "findings": [redact_finding(r) for r in valid_results]})

    print(f"\n{'='*70}")
    print("📈 FINAL CONSOLIDATED SUMMARY")
    print(f"{'='*70}")

    print("\n📊 Findings Detected:")
    print(f"   • Total: {summary['total_findings']}")

    print("\n   🚨 By severity:")
    severity_display_order = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']
    for severity in severity_display_order:
        count = summary['by_severity'].get(severity, 0)
        if count > 0:
            print(f"      {severity}: {count}")

    print("\n   📁 By source:")
    for source, count in summary['by_source'].items():
        print(f"      {source}: {count}")

    print("\n   🔍 Top 5 patterns:")
    top_patterns = sorted(summary['by_pattern'].items(),
                         key=lambda x: x[1], reverse=True)[:5]
    for pattern, count in top_patterns:
        print(f"      {pattern}: {count}")

    print("\n📋 Tracking System:")
    critical_count = tracking_stats.get('by_severity', {}).get('CRITICAL', 0)
    high_count = tracking_stats.get('by_severity', {}).get('HIGH', 0)
    print(f"   • Total critical/high: {critical_count + high_count}")
    print(f"   • Pending review: {tracking_stats['critical_pending']}")

    if tracking_stats.get('reopened_alerts', 0) > 0:
        print("\n   🔄 Re-openings detected:")
        print(f"      • Cases reopened: {tracking_stats['reopened_alerts']}")
        print(f"      • Total re-occurrences: {tracking_stats.get('total_reopens', 0)}")

    if thehive_available:
        print("\n🎯 TheHive Integration:")
        if cases_created > 0:
            print(f"   • New cases created: {cases_created}")
        if tracking_stats.get('thehive_stats'):
            print("\n   📊 Case status:")
            thehive_stats = tracking_stats['thehive_stats']
            for status, count in thehive_stats.items():
                if status:
                    print(f"      • {status}: {count}")
        print("\n   🌐 Dashboard: http://localhost:9000")
    else:
        print("\n⚠️  TheHive: Unavailable")

    critical = get_critical_findings(valid_results)
    if critical:
        print(f"\n⚠️  ATTENTION: {len(critical)} CRITICAL findings require immediate action")

    return summary


if __name__ == "__main__":
    print("=" * 70)
    print("🦅 HAWK-EYE SCANNER - Automated Security Scan")
    print("=" * 70)

    consolidated_output = f"{RESULTS_DIR}/consolidated_{timestamp}.json"
    summary_output = f"{RESULTS_DIR}/summary_{timestamp}.json"
    latest_output = f"{RESULTS_DIR}/latest.json"

    # Pre-warm: load pattern hit counts from previous scans for ranking
    from scanner_base import load_hit_counts, save_hit_counts, start_scan_pool, shutdown_scan_pool
    load_hit_counts()
    # Start regex worker processes now, while this process is single-threaded
    # (workers are forked; forking after threads start is unsafe).
    try:
        start_scan_pool()
    except Exception as e:
        print(f"⚠️  Scan worker pool unavailable, scanning in-process: {e}")

    # Load and expand config (env vars + dynamic sources from SOURCE_* env vars)
    expanded_config = load_expanded_config()
    sources_config = expanded_config.get('sources', {})

    if not sources_config:
        print("⚠️  No sources configured. Set SOURCE_MYSQL_*, SOURCE_S3_* env vars.")
        emit_event({"type": "error", "message": "No sources configured"})
        sys.exit(1)

    # Parse selected sources from --selected-sources (JSON dict)
    selected_sources = None
    if args.selected_sources:
        try:
            selected_sources = json.loads(args.selected_sources)
            print(f"📋 Selected instances per type: {selected_sources}")
        except json.JSONDecodeError as e:
            print(f"⚠️  Invalid selected_sources JSON: {e}")
    
    # Filter sources if specified via --sources flag
    sources_to_scan = list(sources_config.keys())
    if args.sources:
        requested_sources = [s.strip() for s in args.sources.split(',')]
        sources_to_scan = [s for s in requested_sources if s in sources_config]
        if not sources_to_scan:
            print("❌ No valid sources found to scan")
            emit_event({"type": "error", "message": "No valid sources found to scan"})
            sys.exit(1)
        print(f"📋 Selected source types: {', '.join(sources_to_scan)}")
    
    # Inicializar estado del scanner
    scan_id = args.scan_id or f"manual_{timestamp}"
    scanner_state.start_scan(scan_id, sources_to_scan)

    # "Stop" from the dashboard arrives as SIGTERM (scanner service or local
    # subprocess): finish the in-flight sources and report a "stopped" scan.
    def _on_sigterm(signum, frame):
        if scanner_state.request_stop():
            print("🛑 Stop requested")
    signal.signal(signal.SIGTERM, _on_sigterm)

    # Emit start event AFTER filtering so sources reflects what will actually be scanned
    emit_event({
        "type": "start",
        "sources": sources_to_scan,
        "scan_id": scan_id,
        "timestamp": datetime.now().isoformat()
    })

    # 1. SCAN - run hawk_scanner per source (in parallel)
    #    AI classification starts streaming as soon as first source completes
    scan_results = {}
    any_success = False
    stopped_by_user = False

    # --- Streaming AI classification setup ---
    # Queue for findings to classify; AI worker starts before scanning
    ai_queue = queue.Queue()
    ai_state = {'classified': 0}  # mutable container for thread-safe counter
    ai_lock = threading.Lock()

    def _ai_classify_worker():
        """Background worker that classifies findings as they arrive via queue."""
        from ai_classifier import classify_findings, is_available, _get_config, AI_BATCH_SIZE
        import os as _os

        cfg = _get_config()
        if not cfg['enabled'] or not is_available(cfg):
            # Drain the queue without classifying
            while True:
                item = ai_queue.get()
                if item is None:
                    break
            return

        batch_size = int(_os.environ.get('AI_BATCH_SIZE', str(AI_BATCH_SIZE)))
        threshold = cfg['threshold']
        pending = []

        while True:
            item = ai_queue.get()
            if item is None:
                # Sentinel: no more findings coming
                break
            # item is a list of findings from one source
            low_conf = [f for f in item if f.get('confidence', 0.5) < threshold]
            pending.extend(low_conf)

            # Classify in batches whenever we have enough
            while len(pending) >= batch_size:
                batch = pending[:batch_size]
                pending = pending[batch_size:]
                count = classify_findings(batch)
                with ai_lock:
                    ai_state['classified'] += count

        # Classify remaining findings
        if pending:
            count = classify_findings(pending)
            with ai_lock:
                ai_state['classified'] += count

    # Start AI worker thread (it blocks on queue.get until findings arrive)
    ai_thread = threading.Thread(target=_ai_classify_worker, daemon=True)
    ai_thread.start()

    def _scan_one(source_type):
        output_file = f"{RESULTS_DIR}/{source_type}_{timestamp}.json"
        ok = run_scan(source_type, output_file, expanded_config=expanded_config, selected_sources=selected_sources)
        return source_type, output_file, ok

    with ThreadPoolExecutor(max_workers=len(sources_to_scan)) as pool:
        futures = {pool.submit(_scan_one, s): s for s in sources_to_scan}
        for fut in as_completed(futures):
            # Check if stop was requested
            if scanner_state.is_stop_requested():
                stopped_by_user = True
                print("🛑 Stop requested, waiting for pending tasks...")
                for f in futures:
                    f.cancel()
                break

            src, out, ok = fut.result()
            if ok:
                scan_results[src] = out
                any_success = True
                # Feed completed source's findings to AI worker immediately
                if not stopped_by_user:
                    try:
                        with open(out, 'r') as _f:
                            source_findings = json.load(_f)
                        if isinstance(source_findings, list) and source_findings:
                            ai_queue.put(source_findings)
                    except Exception:
                        pass

    # Signal AI worker: no more findings
    ai_queue.put(None)

    # Si se detuvo por el usuario, marcar como stopped
    if stopped_by_user:
        scanner_state.mark_stopped()
        emit_event({"type": "stopped", "message": "Scan stopped by user"})
        print("\n🛑 Scan stopped by user")
    elif any_success:
        scanner_state.mark_completed()

    # Si no hubo éxito y no fue detenido por usuario, es error
    if not any_success and not stopped_by_user:
        scanner_state.mark_error()
        emit_event({"type": "error", "message": "No scans succeeded"})
        emit_event({"type": "done", "status": "failed"})
        ai_thread.join(timeout=5)
        print("\n❌ No scans succeeded")
        sys.exit(1)

    # Si se detuvo el scan pero hay resultados parciales, procesarlos
    if any_success:
        results = consolidate_results(scan_results, consolidated_output)

        # Wait for AI classification to finish (it's been running in parallel with scanning)
        if not stopped_by_user:
            print(f"\n{'='*70}")
            print("🤖 AI Classification (streaming — overlapped with scan)...")
            print(f"{'='*70}")
            ai_thread.join(timeout=300)  # wait up to 5 min
            with ai_lock:
                ai_count = ai_state['classified']
            if ai_count > 0:
                emit_event({
                    "type": "ai_classify",
                    "classified": ai_count,
                    "timestamp": datetime.now().isoformat()
                })
            print(f"  [ai] Streaming classification complete: {ai_count} findings classified")
        else:
            ai_thread.join(timeout=5)

        # 2. TRACKING (grouped by hash)
        print(f"\n{'='*70}")
        print("🔄 Processing with tracking system...")
        print(f"{'='*70}")

        alert_mgr = AlertManager()

        # Group findings by hash
        findings_by_hash = {}
        for finding in results:
            alert_hash = alert_mgr._generate_hash(finding)
            if alert_hash not in findings_by_hash:
                findings_by_hash[alert_hash] = []
            findings_by_hash[alert_hash].append(finding)

        # Consolidate representative findings per location
        consolidated_findings = []
        for _alert_hash, findings_group in findings_by_hash.items():
            if scanner_state.check_stop():
                print("🛑 Stopping processing due to user request")
                break
            representative_finding = findings_group[0]
            all_matches = []
            for f in findings_group:
                all_matches.extend(f.get('matches', []))
            representative_finding['matches'] = all_matches
            consolidated_findings.append(representative_finding)

        # Process all findings in a single DB batch
        processed_results = alert_mgr.process_findings_batch(consolidated_findings)

        new_alerts = []
        duplicate_count = 0
        reopen_count = 0

        for processed in processed_results:
            if processed['is_new']:
                new_alerts.append(processed)
                if processed.get('is_reopen'):
                    reopen_count += 1
                finding_data = processed.get('finding', {})
                emit_event({
                    "type": "finding",
                    "source": finding_data.get('data_source', 'unknown'),
                    "pattern": finding_data.get('pattern_name', 'unknown'),
                    "severity": finding_data.get('severity', 'unknown'),
                    "location": finding_data.get('location', ''),
                    "is_new": not processed.get('is_reopen', False),
                    "is_reopen": processed.get('is_reopen', False),
                    "timestamp": datetime.now().isoformat()
                })
            else:
                duplicate_count += 1

        print("\n📊 Tracking results:")
        print(f"   • Total findings: {len(results)}")
        print(f"   • Unique locations: {len(findings_by_hash)}")
        print(f"   • NEW alerts: {len(new_alerts)}")
        if reopen_count > 0:
            print(f"   • Re-openings: {reopen_count} 🔄")
        print(f"   • Already seen: {duplicate_count}")

        stats = alert_mgr.get_stats()
        if stats['critical_pending'] > 0:
            print(f"\n   ⚠️  {stats['critical_pending']} CRITICAL alerts pending")

        # 3. DISPLAY FINDINGS
        display_findings(results)

        # Prepare data for notifications and summary
        unique_findings = [group[0] for group in findings_by_hash.values()]
        duration = (datetime.now() - _scan_start_time).total_seconds()
        summary_data = {
            "scan_date": datetime.now().isoformat(),
            "total_findings": len(unique_findings),
            "by_severity": dict(Counter([r.get('severity', 'unknown') for r in unique_findings])),
            "by_pattern": dict(Counter([r.get('pattern_name', 'unknown') for r in unique_findings])),
            "by_source": dict(Counter([r.get('data_source', 'unknown') for r in unique_findings])),
            "duration_seconds": round(duration, 1),
        }

        # 4. EMIT SUMMARY
        emit_event({
            "type": "summary",
            "total": len(unique_findings),
            "new": len(new_alerts),
            "duration": summary_data["duration_seconds"],
            "stopped": stopped_by_user
        })

        _write_redacted_json(latest_output, results)
        _prune_old_results()

        # 5. FINAL SUMMARY (written to file)
        stats_final = alert_mgr.get_stats()
        generate_final_summary(results, summary_output, stats_final, 0, False)

        # 6. NOTIFICATIONS — fast channels (SMTP, Slack, Teams, Webhook)
        if not stopped_by_user:  # Solo enviar notificaciones si no se detuvo manualmente
            print(f"\n{'='*70}")
            print("📨 Sending notifications...")
            print(f"{'='*70}")

            expanded_conn_file = prepare_expanded_connection(config=expanded_config)
            try:
                notifier = NotificationManager(config_path=expanded_conn_file)  # reads it in __init__
            finally:
                _remove_quietly(expanded_conn_file)
            notif_results = notifier.send_fast_channels(summary_data, stats, new_alerts)
            for ch, res in notif_results.items():
                ch_status = res.get('status', 'unknown')
                ch_reason = res.get('reason')
                print(f"   • {ch}: {ch_status}" + (f" ({ch_reason})" if ch_reason else ""))
                emit_event({
                    "type": "notify",
                    "channel": ch,
                    "status": ch_status,
                    "reason": ch_reason,
                    "timestamp": datetime.now().isoformat()
                })

            # 7. THEHIVE — runs synchronously so "done" only emits after all cases are created
            def _run_thehive_background():
                emit_event({"type": "thehive_start", "timestamp": datetime.now().isoformat()})
                try:
                    cases = notifier.send_thehive_channel(summary_data, stats, new_alerts, alert_mgr=alert_mgr)
                    emit_event({"type": "thehive_done", "cases": cases, "timestamp": datetime.now().isoformat()})
                    print(f"[thehive] Background: {cases} case(s) created/synced")
                except Exception as e:
                    emit_event({"type": "thehive_done", "cases": 0, "error": str(e), "timestamp": datetime.now().isoformat()})
                    print(f"[thehive] Background error: {sanitize(str(e))}")

            thehive_thread = threading.Thread(target=_run_thehive_background, daemon=False)
            thehive_thread.start()
            thehive_thread.join(timeout=120)  # wait up to 2 min; done emitted after
        else:
            print("\n⏹️  Notifications skipped - scan was stopped by user")

        # 7.5. PERSIST pattern hit counts for future ranking
        try:
            save_hit_counts()
        except Exception:
            pass
        shutdown_scan_pool()

        # 8. DONE — emitted last so the UI marks completion after TheHive finishes
        final_status = "stopped" if stopped_by_user else "completed"
        emit_event({"type": "done", "status": final_status})

        if stopped_by_user:
            print(f"\n{'='*70}")
            print("⏹️  Scan stopped by user")
            print(f"📁 Partial results saved in: {ALERTS_DIR}/")
            print(f"{'='*70}\n")
        else:
            print(f"\n{'='*70}")
            print("✅ Scan completed successfully")
            print(f"📁 Results saved in: {ALERTS_DIR}/")
            print(f"{'='*70}\n")
    else:
        emit_event({"type": "done", "status": "stopped"})
        print(f"\n{'='*70}")
        print("⏹️  Scan stopped - no results")
        print(f"{'='*70}\n")
