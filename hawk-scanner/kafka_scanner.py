#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Kafka scanner for Poirot DSPM.
Tails the last N messages from each topic/partition and applies fingerprint patterns.
"""

import json
import re
import hashlib
from datetime import datetime
from scanner_base import load_patterns
from safe_regex import safe_findall
from validators import get_validator
from confidence import calculate_confidence
from log_sanitizer import sanitize


def _extract_strings(value):
    """
    Extract all scannable string values from a value.
    Plain strings are returned directly. JSON is only parsed if the value
    starts with '{' or '[' to avoid unnecessary json.loads() on plain text.
    """
    if isinstance(value, bytes):
        value = value.decode('utf-8', errors='replace')
    if isinstance(value, str):
        scan_strings = [value]
        # Only parse as JSON if it looks like JSON
        stripped = value.strip()
        if stripped and stripped[0] in ('{', '['):
            try:
                parsed = json.loads(value)
                scan_strings.extend(_walk_json(parsed))
            except (json.JSONDecodeError, ValueError):
                pass
        return scan_strings
    elif isinstance(value, (dict, list)):
        return _walk_json(value)
    return [str(value)]


def _walk_json(obj):
    """Recursively extract all leaf string values from a JSON object."""
    strings = []
    if isinstance(obj, str):
        strings.append(obj)
    elif isinstance(obj, dict):
        for v in obj.values():
            strings.extend(_walk_json(v))
    elif isinstance(obj, list):
        for item in obj:
            strings.extend(_walk_json(item))
    return strings


def execute(config, fingerprint_path, output_file=None, source_name=None, event_callback=None):
    """
    Scan Kafka topics for sensitive data patterns.

    Tail mode: reads last max_messages from each topic/partition.
    Incremental mode: resumes from last saved offset per topic/partition.
    Returns list of finding dicts.
    """
    from kafka import KafkaConsumer, TopicPartition

    bootstrap_servers = config.get('bootstrap_servers', 'localhost:9092')
    topics_raw = config.get('topics') or config.get('topic', '')
    topics = [t.strip() for t in topics_raw.split(',') if t.strip()]
    max_messages = int(config.get('max_messages', 1000))
    group_id = config.get('group_id', 'poirot-scanner')
    incremental = str(config.get('incremental', 'true')).lower() not in ('false', '0', 'no')

    # SASL auth (optional)
    consumer_kwargs = {
        'bootstrap_servers': bootstrap_servers,
        'consumer_timeout_ms': 2000,
        'auto_offset_reset': 'earliest',
        'enable_auto_commit': False,
        'group_id': group_id,
        'value_deserializer': lambda v: v,  # raw bytes
    }

    sasl_mechanism = config.get('sasl_mechanism', 'none').upper().strip()
    username = config.get('username')
    password = config.get('password')

    if sasl_mechanism in ('', 'NONE', 'PLAINTEXT'):
        pass  # no auth

    elif sasl_mechanism == 'IAM':
        # AWS MSK IAM authentication via OAUTHBEARER + SigV4 token
        from aws_msk_iam_sasl_signer.MSKAuthTokenProvider import generate_auth_token

        aws_region = config.get('aws_region', 'us-east-1')

        class _IAMTokenProvider:
            def __init__(self, region):
                self.region = region

            def token(self):
                tok, expiry_ms = generate_auth_token(self.region)
                return tok, expiry_ms / 1000.0

        consumer_kwargs['security_protocol'] = 'SASL_SSL'
        consumer_kwargs['sasl_mechanism'] = 'OAUTHBEARER'
        consumer_kwargs['sasl_oauth_token_provider'] = _IAMTokenProvider(aws_region)

    elif username and password:
        consumer_kwargs['sasl_plain_username'] = username
        consumer_kwargs['sasl_plain_password'] = password
        consumer_kwargs['sasl_mechanism'] = sasl_mechanism or 'PLAIN'
        consumer_kwargs['security_protocol'] = config.get('security_protocol', 'SASL_PLAINTEXT')

    patterns = load_patterns(fingerprint_path)
    src_label = source_name or 'kafka'
    checkpoint_source = f'kafka:{src_label}'

    # Initialize checkpoint system for offset tracking
    checkpoint_mod = None
    if incremental:
        try:
            import checkpoint_manager
            checkpoint_manager.init_checkpoints()
            checkpoint_mod = checkpoint_manager
            print(f"  [kafka] Incremental scanning enabled (offset tracking)")
        except Exception as e:
            print(f"  [kafka] Checkpoint init failed, doing full scan: {e}")
            incremental = False

    def _emit(event):
        if event_callback:
            event_callback(event)

    findings = []

    try:
        consumer = KafkaConsumer(**consumer_kwargs)
        _emit({
            'type': 'scan_progress',
            'source': f'kafka:{src_label}',
            'message': f'Connected to {bootstrap_servers}',
            'timestamp': datetime.now().isoformat(),
        })

        for topic in topics:
            try:
                # Get partitions for this topic
                partitions = consumer.partitions_for_topic(topic)
                if not partitions:
                    print(f"  [kafka] Topic '{topic}' has no partitions or doesn't exist, skipping")
                    continue

                _emit({
                    'type': 'scan_progress',
                    'source': f'kafka:{src_label}',
                    'message': f'Scanning topic {topic} ({len(partitions)} partitions)',
                    'timestamp': datetime.now().isoformat(),
                })

                # Calculate per-partition message limit
                per_partition_limit = max(1, max_messages // len(partitions))

                topic_findings = {}  # (topic, pattern_name) → finding

                seen_hashes = set()  # deduplicate messages within this topic

                for partition in partitions:
                    tp = TopicPartition(topic, partition)
                    consumer.assign([tp])

                    # Incremental: resume from saved offset, otherwise start from 0
                    start_offset = 0
                    checkpoint_key = f'{topic}:{partition}'
                    if incremental and checkpoint_mod:
                        cp = checkpoint_mod.get_checkpoint(checkpoint_source, checkpoint_key)
                        if cp and cp.get('last_max_id') is not None:
                            start_offset = cp['last_max_id'] + 1  # resume after last consumed
                            print(f"  [kafka]   {topic}:{partition} resuming from offset {start_offset}")

                    consumer.seek(tp, start_offset)

                    # Collect the tail per_partition_limit messages via sliding window
                    from collections import deque
                    tail_msgs = deque(maxlen=per_partition_limit)
                    for _msg in consumer:
                        tail_msgs.append(_msg)

                    max_offset = start_offset - 1 if start_offset > 0 else None

                    for msg in tail_msgs:
                        # Track max offset for checkpoint
                        if max_offset is None or msg.offset > max_offset:
                            max_offset = msg.offset

                        # Deduplicate: skip messages with identical content
                        msg_hash = hashlib.md5(msg.value).hexdigest()
                        if msg_hash in seen_hashes:
                            continue
                        seen_hashes.add(msg_hash)

                        # Decode value
                        try:
                            raw_value = msg.value.decode('utf-8', errors='replace')
                        except Exception:
                            continue

                        # Extract all scannable strings
                        scan_strings = _extract_strings(raw_value)

                        for pattern_name, pinfo in patterns.items():
                            validator_fn = get_validator(pinfo.get('validator')) if pinfo.get('validator') else None
                            for s in scan_strings:
                                try:
                                    matches = safe_findall(pinfo['regex'], s)
                                except (re.error, TimeoutError):
                                    continue
                                if not matches:
                                    continue
                                if validator_fn:
                                    matches = [m for m in matches if validator_fn(str(m))]
                                    if not matches:
                                        continue

                                # Deduplicate per (topic, pattern_name)
                                key = (topic, pattern_name)
                                if key not in topic_findings:
                                    conf = calculate_confidence(
                                        str(matches[0]), pattern_name,
                                        {'has_validator': bool(validator_fn),
                                         'validator_passed': bool(validator_fn),
                                         'category': pinfo.get('category', '')}
                                    )
                                    topic_findings[key] = {
                                        'data_source': 'kafka',
                                        'pattern_name': pattern_name,
                                        'severity': pinfo['severity'],
                                        'confidence': conf,
                                        'topic': topic,
                                        'partition': msg.partition,
                                        'offset': msg.offset,
                                        'location': topic,
                                        'matches': [],
                                        'sample_text': raw_value[:200],
                                        'source_name': source_name or 'kafka',
                                    }

                                existing = topic_findings[key]
                                # Accumulate up to 5 unique sample matches
                                for m in matches:
                                    if m not in existing['matches'] and len(existing['matches']) < 5:
                                        existing['matches'].append(m)

                    # Save checkpoint for this partition
                    if incremental and checkpoint_mod and max_offset is not None:
                        checkpoint_mod.save_checkpoint(
                            checkpoint_source, checkpoint_key,
                            last_max_id=max_offset,
                            row_count=len(tail_msgs),
                        )

                findings.extend(topic_findings.values())

            except Exception as e:
                print(f"  [kafka] Error scanning topic '{topic}': {sanitize(str(e))}")

        consumer.close()

    except Exception as e:
        print(f"  [kafka] Consumer error: {sanitize(str(e))}")
        raise

    if output_file:
        with open(output_file, 'w') as f:
            json.dump(findings, f, indent=2)

    print(f"  [kafka] Found {len(findings)} findings across {len(topics)} topic(s)")
    return findings
