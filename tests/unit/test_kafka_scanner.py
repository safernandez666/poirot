"""Kafka scanner end-to-end with an in-memory fake broker (no Kafka needed)."""
import json
import os
import sys
import types
from collections import namedtuple

import pytest

sys.path.insert(0, os.path.dirname(__file__))
from test_patterns_corpus import CORPUS  # noqa: E402

pytestmark = pytest.mark.unit

FINGERPRINT = os.path.join(os.path.dirname(__file__), "..", "..", "hawk-scanner", "fingerprint.yml")
Msg = namedtuple("Msg", "value partition offset")


@pytest.fixture
def fake_kafka(monkeypatch):
    topics = {}

    class TopicPartition(namedtuple("TP", "topic partition")):
        pass

    class KafkaConsumer:
        def __init__(self, **kwargs):
            self.assigned = None

        def partitions_for_topic(self, topic):
            return {0} if topic in topics else None

        def assign(self, tps):
            self.assigned = tps[0]

        def seek(self, tp, offset):
            self.offset = offset

        def __iter__(self):
            msgs = topics[self.assigned.topic]
            return iter([m for m in msgs if m.offset >= self.offset])

        def close(self):
            pass

    monkeypatch.setitem(sys.modules, "kafka", types.SimpleNamespace(KafkaConsumer=KafkaConsumer,
                                                                    TopicPartition=TopicPartition))
    return topics


def test_kafka_findings_from_plain_and_json_messages(fake_kafka):
    import kafka_scanner
    iban, iban_value = CORPUS["IBAN"]
    fake_kafka["payments"] = [
        Msg(f"wire {iban}".encode(), 0, 0),
        Msg(json.dumps({"user": {"note": "card 4532015112830366", "pwd": "password=Hunter22!"}}).encode(), 0, 1),
        Msg(f"wire {iban}".encode(), 0, 2),           # duplicate content: skipped
        Msg(b"nothing sensitive here", 0, 3),
    ]
    findings = kafka_scanner.execute({"bootstrap_servers": "fake:9092", "topics": "payments",
                                      "incremental": "false"}, FINGERPRINT, source_name="demo")
    by_pattern = {f["pattern_name"]: f for f in findings}
    assert by_pattern["IBAN"]["matches"] == [iban_value]          # full value (findall bug)
    assert by_pattern["IBAN"]["offset"] == 0
    assert by_pattern["Credit Card - Visa"]["offset"] == 1
    # JSON leaves are scanned besides the raw message (raw JSON adds '"}}' here)
    assert "password=Hunter22!" in by_pattern["Generic Password"]["matches"]
    assert all(f["topic"] == "payments" and f["source_name"] == "demo" for f in findings)
    # one finding per (topic, pattern)
    assert len(findings) == len(by_pattern)
