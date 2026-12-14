#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Demo Kafka producer for Poirot DSPM.
Creates topics and produces synthetic messages with embedded sensitive data.
Run once via the kafka-setup Docker service.
"""

import json
import os
import random
import time

BOOTSTRAP_SERVERS = os.environ.get('KAFKA_BOOTSTRAP_SERVERS', 'redpanda:9092')
MESSAGES_PER_TOPIC = 50

# ─── Synthetic data helpers ───────────────────────────────────────────────────

def _rand_cc():
    """Fake Visa-style credit card number (passes Luhn-like pattern)."""
    return f"4{random.randint(100,999)}-{random.randint(1000,9999)}-{random.randint(1000,9999)}-{random.randint(1000,9999)}"

def _rand_email():
    names = ["alice", "bob", "carol", "dave", "eve", "frank"]
    domains = ["example.com", "test.org", "demo.net"]
    return f"{random.choice(names)}{random.randint(1,99)}@{random.choice(domains)}"

def _rand_ssn():
    return f"{random.randint(100,999)}-{random.randint(10,99)}-{random.randint(1000,9999)}"

def _rand_phone():
    return f"+1-{random.randint(200,999)}-{random.randint(100,999)}-{random.randint(1000,9999)}"

def _rand_iban():
    return f"GB{random.randint(10,99)}BARC{random.randint(10000000,99999999):08d}{random.randint(10000000,99999999):08d}"

def _rand_aws_key():
    chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    return "AKIA" + "".join(random.choices(chars, k=16))

def _rand_aws_secret():
    chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/"
    return "".join(random.choices(chars, k=40))

def _rand_password():
    words = ["hunter2", "P@ssw0rd!", "SecretABC123", "Tr0ub4dor&3", "correct-horse"]
    return random.choice(words)


# ─── Message generators ───────────────────────────────────────────────────────

def make_transaction():
    return json.dumps({
        "transaction_id": f"txn-{random.randint(100000,999999)}",
        "amount": round(random.uniform(10, 5000), 2),
        "currency": "USD",
        "card_number": _rand_cc(),
        "customer_email": _rand_email(),
        "status": random.choice(["approved", "declined", "pending"]),
        "timestamp": f"2026-02-{random.randint(1,28):02d}T{random.randint(0,23):02d}:{random.randint(0,59):02d}:00Z"
    })

def make_employee_record():
    first = random.choice(["Alice", "Bob", "Carol", "Dave", "Eve"])
    last = random.choice(["Smith", "Jones", "Williams", "Brown", "Davis"])
    return json.dumps({
        "employee_id": f"EMP{random.randint(1000,9999)}",
        "name": f"{first} {last}",
        "ssn": _rand_ssn(),
        "phone": _rand_phone(),
        "iban": _rand_iban(),
        "email": _rand_email(),
        "department": random.choice(["Engineering", "HR", "Finance", "Sales"]),
    })

def make_app_log():
    level = random.choice(["INFO", "WARN", "ERROR", "DEBUG"])
    messages = [
        f"[{level}] AWS credentials loaded: access_key={_rand_aws_key()} secret={_rand_aws_secret()}",
        f"[{level}] Database password from config: password={_rand_password()}",
        f"[{level}] User login attempt from {_rand_email()} - success",
        f"[{level}] API key rotation: new_key={_rand_aws_key()}",
        f"[{level}] Backup completed, encryption key: {_rand_password()}",
        f"[{level}] SMTP auth configured user={_rand_email()} pass={_rand_password()}",
    ]
    return random.choice(messages)


TOPICS_CONFIG = {
    "transactions":  make_transaction,
    "employee_data": make_employee_record,
    "app_logs":      make_app_log,
}


# ─── Producer ─────────────────────────────────────────────────────────────────

def wait_for_broker(bootstrap_servers, retries=30, delay=3):
    """Wait until Kafka broker is reachable."""
    from kafka import KafkaConsumer
    from kafka.errors import NoBrokersAvailable

    print(f"[kafka-setup] Waiting for broker at {bootstrap_servers}...")
    for attempt in range(1, retries + 1):
        try:
            c = KafkaConsumer(
                bootstrap_servers=bootstrap_servers,
                consumer_timeout_ms=2000,
                request_timeout_ms=3000,
                connections_max_idle_ms=4000,
            )
            c.topics()  # triggers connection
            c.close()
            print(f"[kafka-setup] Broker ready after {attempt} attempt(s)")
            return True
        except NoBrokersAvailable:
            print(f"[kafka-setup] Attempt {attempt}/{retries}: broker not ready, retrying in {delay}s...")
            time.sleep(delay)
        except Exception as e:
            print(f"[kafka-setup] Attempt {attempt}/{retries}: {e}, retrying in {delay}s...")
            time.sleep(delay)
    return False


def create_topics(bootstrap_servers, topics):
    """Create topics if they don't exist (Redpanda auto-creates, but explicit is cleaner)."""
    from kafka.admin import KafkaAdminClient, NewTopic
    from kafka.errors import TopicAlreadyExistsError

    admin = KafkaAdminClient(bootstrap_servers=bootstrap_servers, client_id='poirot-setup')
    existing = set(admin.list_topics())
    new_topics = [NewTopic(name=t, num_partitions=3, replication_factor=1)
                  for t in topics if t not in existing]
    if new_topics:
        try:
            admin.create_topics(new_topics, validate_only=False)
            print(f"[kafka-setup] Created topics: {[t.name for t in new_topics]}")
        except TopicAlreadyExistsError:
            pass
    else:
        print("[kafka-setup] Topics already exist")
    admin.close()


def produce_messages(bootstrap_servers):
    """Produce synthetic demo messages to each topic."""
    from kafka import KafkaProducer

    producer = KafkaProducer(
        bootstrap_servers=bootstrap_servers,
        value_serializer=lambda v: v.encode('utf-8'),
        acks='all',
    )

    total = 0
    for topic, generator in TOPICS_CONFIG.items():
        print(f"[kafka-setup] Producing {MESSAGES_PER_TOPIC} messages to '{topic}'...")
        for _ in range(MESSAGES_PER_TOPIC):
            msg = generator()
            producer.send(topic, value=msg)
            total += 1
        producer.flush()
        print(f"[kafka-setup]   ✓ {topic}: {MESSAGES_PER_TOPIC} messages sent")

    producer.close()
    print(f"[kafka-setup] Done. Total messages produced: {total}")


if __name__ == '__main__':
    if not wait_for_broker(BOOTSTRAP_SERVERS):
        print("[kafka-setup] ERROR: Broker not available after retries. Exiting.")
        raise SystemExit(1)

    create_topics(BOOTSTRAP_SERVERS, list(TOPICS_CONFIG.keys()))
    produce_messages(BOOTSTRAP_SERVERS)
    print("[kafka-setup] Demo data ready.")
