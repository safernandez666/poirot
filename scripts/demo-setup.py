#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Demo setup script for Poirot DSPM.

Seeds MySQL, S3 (LocalStack) and Kafka/Redpanda with synthetic sensitive data
so the demo environment is ready to scan out of the box.

Run via Docker:   docker compose --profile demo up -d
Run standalone:   python demo_setup.py
"""

import json
import os
import random
import sys
import time

# Add parent dir so we can import shared modules
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'hawk-scanner'))
from log_sanitizer import sanitize

# ─── Config from environment ──────────────────────────────────────────────────

MYSQL_HOST     = os.environ.get('MYSQL_HOST',     'hawk-mysql')
MYSQL_PORT     = int(os.environ.get('MYSQL_PORT', 3306))
MYSQL_USER     = os.environ.get('MYSQL_USER',     'root')
MYSQL_PASSWORD = os.environ.get('MYSQL_PASSWORD', '')
MYSQL_DATABASE = os.environ.get('MYSQL_DATABASE', 'pocdb')

S3_ENDPOINT    = os.environ.get('S3_ENDPOINT',    'http://localstack:4566')
S3_BUCKET      = os.environ.get('S3_BUCKET',      'poc-bucket')
S3_ACCESS_KEY  = os.environ.get('S3_ACCESS_KEY',  '')
S3_SECRET_KEY  = os.environ.get('S3_SECRET_KEY',  '')
S3_REGION      = os.environ.get('S3_REGION',      'us-east-1')

KAFKA_SERVERS  = os.environ.get('KAFKA_BOOTSTRAP_SERVERS', 'redpanda:9092')
KAFKA_MESSAGES = int(os.environ.get('KAFKA_MESSAGES_PER_TOPIC', 50))


# ─── Synthetic data ───────────────────────────────────────────────────────────

def _cc():
    return f"4{random.randint(100,999)}-{random.randint(1000,9999)}-{random.randint(1000,9999)}-{random.randint(1000,9999)}"

def _email():
    names   = ["alice", "bob", "carol", "dave", "eve", "frank", "grace"]
    domains = ["example.com", "test.org", "demo.net", "company.io"]
    return f"{random.choice(names)}{random.randint(1,99)}@{random.choice(domains)}"

def _ssn():
    return f"{random.randint(100,999)}-{random.randint(10,99)}-{random.randint(1000,9999)}"

def _phone():
    return f"+1-{random.randint(200,999)}-{random.randint(100,999)}-{random.randint(1000,9999)}"

def _iban():
    return f"GB{random.randint(10,99)}BARC{random.randint(10000000,99999999):08d}{random.randint(10000000,99999999):08d}"

def _aws_key():
    chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    return "AKIA" + "".join(random.choices(chars, k=16))

def _aws_secret():
    chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/"
    return "".join(random.choices(chars, k=40))

def _password():
    return random.choice(["hunter2", "P@ssw0rd!", "SecretABC123", "Tr0ub4dor&3", "correct-horse"])

def _private_key():
    return "-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA0Z3VS5JJcds3xfn/ygWyF8PbnGy0AHB7\n-----END RSA PRIVATE KEY-----"

def _jwt():
    return "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"

def _bitcoin():
    return random.choice(["1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"])


# ─── MySQL ────────────────────────────────────────────────────────────────────

def wait_for_mysql(retries=30, delay=3):
    import pymysql
    print(f"[mysql] Waiting for {MYSQL_HOST}:{MYSQL_PORT}...")
    for attempt in range(1, retries + 1):
        try:
            conn = pymysql.connect(host=MYSQL_HOST, port=MYSQL_PORT,
                                   user=MYSQL_USER, password=MYSQL_PASSWORD,
                                   connect_timeout=3)
            conn.close()
            print(f"[mysql] Ready after {attempt} attempt(s)")
            return True
        except Exception as e:
            print(f"[mysql] Attempt {attempt}/{retries}: {sanitize(str(e))}")
            time.sleep(delay)
    return False


def setup_mysql():
    import pymysql
    print("[mysql] Seeding demo data...")
    try:
        conn = pymysql.connect(host=MYSQL_HOST, port=MYSQL_PORT,
                               user=MYSQL_USER, password=MYSQL_PASSWORD,
                               database=MYSQL_DATABASE, charset='utf8mb4')
        cur = conn.cursor()

        cur.execute("""
            CREATE TABLE IF NOT EXISTS customers (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(255), email VARCHAR(255), phone VARCHAR(50),
                ssn VARCHAR(20), card_number VARCHAR(50),
                api_key VARCHAR(255), notes TEXT
            )
        """)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS payments (
                id INT AUTO_INCREMENT PRIMARY KEY,
                customer_id INT, card_number VARCHAR(50),
                iban VARCHAR(60), amount DECIMAL(10,2)
            )
        """)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(255), password VARCHAR(255),
                jwt_token TEXT, aws_key VARCHAR(100)
            )
        """)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS servers (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(255), private_ip VARCHAR(50), ssh_key TEXT
            )
        """)

        # Skip if already seeded
        cur.execute("SELECT COUNT(*) FROM customers")
        if cur.fetchone()[0] > 0:
            print("[mysql] Already seeded, skipping.")
            conn.close()
            return

        for i in range(20):
            cur.execute(
                "INSERT INTO customers (name,email,phone,ssn,card_number,api_key,notes) VALUES (%s,%s,%s,%s,%s,%s,%s)",
                (f"Customer {i}", _email(), _phone(), _ssn(), _cc(), _aws_key(), _bitcoin()))
            cur.execute(
                "INSERT INTO payments (customer_id,card_number,iban,amount) VALUES (%s,%s,%s,%s)",
                (i+1, _cc(), _iban(), round(random.uniform(10, 1000), 2)))
            cur.execute(
                "INSERT INTO users (username,password,jwt_token,aws_key) VALUES (%s,%s,%s,%s)",
                (f"user{i}", _password(), _jwt(), _aws_key()))
            cur.execute(
                "INSERT INTO servers (name,private_ip,ssh_key) VALUES (%s,%s,%s)",
                (f"server{i}.internal", f"192.168.1.{random.randint(2,254)}", _private_key()))

        conn.commit()
        cur.close()
        conn.close()
        print("[mysql] ✅ 80 rows seeded (20 × 4 tables)")

    except Exception as e:
        print(f"[mysql] ❌ Error: {sanitize(str(e))}")
        raise


# ─── S3 (LocalStack) ──────────────────────────────────────────────────────────

def wait_for_s3(retries=30, delay=3):
    import boto3
    from botocore.exceptions import EndpointConnectionError, ClientError
    print(f"[s3] Waiting for {S3_ENDPOINT}...")
    for attempt in range(1, retries + 1):
        try:
            s3 = boto3.client('s3', endpoint_url=S3_ENDPOINT,
                              aws_access_key_id=S3_ACCESS_KEY,
                              aws_secret_access_key=S3_SECRET_KEY,
                              region_name=S3_REGION)
            s3.list_buckets()
            print(f"[s3] Ready after {attempt} attempt(s)")
            return True
        except Exception as e:
            print(f"[s3] Attempt {attempt}/{retries}: {sanitize(str(e))}")
            time.sleep(delay)
    return False


def setup_s3():
    import boto3
    print("[s3] Seeding demo data...")
    try:
        s3 = boto3.client('s3', endpoint_url=S3_ENDPOINT,
                          aws_access_key_id=S3_ACCESS_KEY,
                          aws_secret_access_key=S3_SECRET_KEY,
                          region_name=S3_REGION)

        # Create bucket (idempotent)
        try:
            s3.head_bucket(Bucket=S3_BUCKET)
            print(f"[s3] Bucket '{S3_BUCKET}' already exists")
        except Exception:
            s3.create_bucket(Bucket=S3_BUCKET)
            print(f"[s3] Created bucket '{S3_BUCKET}'")

        def put(key, data):
            s3.put_object(Bucket=S3_BUCKET, Key=key,
                          Body=json.dumps(data, indent=2).encode())

        # customers.json
        put('customers.json', [
            {"id": i, "name": f"Customer {i}", "email": _email(),
             "phone": _phone(), "ssn": _ssn(), "card": _cc(),
             "api_key": _aws_key(), "bitcoin": _bitcoin()}
            for i in range(30)
        ])

        # config/secrets.json
        put('config/secrets.json', {
            "database": {"host": "localhost", "password": _password(), "api_key": _aws_key()},
            "aws":      {"access_key": _aws_key(), "secret_key": _aws_secret()},
            "jwt":       _jwt(),
            "private_key": _private_key(),
        })

        # logs/app.json
        put('logs/app-2026-02-22.json', [
            {"timestamp": f"2026-02-22T{i:02d}:00:00Z",
             "level": random.choice(["INFO", "WARN", "ERROR"]),
             "message": f"User login: {_email()}",
             "ip": f"192.168.1.{random.randint(2,254)}",
             "session": _jwt()[:50] + "..."}
            for i in range(50)
        ])

        # finance/transactions.json
        put('finance/transactions.json', [
            {"id": f"TXN{i:05d}", "card": _cc(), "iban": _iban(),
             "amount": round(random.uniform(10, 5000), 2), "email": _email()}
            for i in range(25)
        ])

        # crypto/wallets.json
        put('crypto/wallets.json', {
            "wallets": [
                {"type": "bitcoin",  "address": _bitcoin()},
                {"type": "ethereum", "address": "0x71C7656EC7ab88b098defB751B7401B5f6d8976F"},
            ]
        })

        print("[s3] ✅ 5 files uploaded to poc-bucket")

    except Exception as e:
        print(f"[s3] ❌ Error: {sanitize(str(e))}")
        raise


# ─── Kafka (Redpanda) ─────────────────────────────────────────────────────────

def wait_for_kafka(retries=30, delay=3):
    from kafka import KafkaConsumer
    from kafka.errors import NoBrokersAvailable
    print(f"[kafka] Waiting for {KAFKA_SERVERS}...")
    for attempt in range(1, retries + 1):
        try:
            c = KafkaConsumer(bootstrap_servers=KAFKA_SERVERS,
                              consumer_timeout_ms=2000, request_timeout_ms=3000)
            c.topics()
            c.close()
            print(f"[kafka] Ready after {attempt} attempt(s)")
            return True
        except NoBrokersAvailable:
            print(f"[kafka] Attempt {attempt}/{retries}: broker not ready")
            time.sleep(delay)
        except Exception as e:
            print(f"[kafka] Attempt {attempt}/{retries}: {sanitize(str(e))}")
            time.sleep(delay)
    return False


def setup_kafka():
    from kafka.admin import KafkaAdminClient, NewTopic
    from kafka.errors import TopicAlreadyExistsError
    from kafka import KafkaProducer

    print("[kafka] Seeding demo data...")
    topics_config = {
        "transactions":  lambda: json.dumps({
            "transaction_id": f"txn-{random.randint(100000,999999)}",
            "amount": round(random.uniform(10, 5000), 2),
            "currency": "USD",
            "card_number": _cc(),
            "customer_email": _email(),
            "status": random.choice(["approved", "declined", "pending"]),
        }),
        "employee_data": lambda: json.dumps({
            "employee_id": f"EMP{random.randint(1000,9999)}",
            "name": random.choice(["Alice Smith", "Bob Jones", "Carol Williams"]),
            "ssn": _ssn(), "phone": _phone(), "iban": _iban(), "email": _email(),
            "department": random.choice(["Engineering", "HR", "Finance", "Sales"]),
        }),
        "app_logs": lambda: random.choice([
            f"[INFO] AWS credentials loaded: access_key={_aws_key()} secret={_aws_secret()}",
            f"[WARN] Database password from config: password={_password()}",
            f"[ERROR] User login attempt from {_email()} - success",
            f"[DEBUG] SMTP auth configured user={_email()} pass={_password()}",
        ]),
    }

    try:
        # Create topics
        admin = KafkaAdminClient(bootstrap_servers=KAFKA_SERVERS, client_id='poirot-demo-setup')
        existing = set(admin.list_topics())
        new_topics = [NewTopic(name=t, num_partitions=3, replication_factor=1)
                      for t in topics_config if t not in existing]
        if new_topics:
            try:
                admin.create_topics(new_topics, validate_only=False)
                print(f"[kafka] Created topics: {[t.name for t in new_topics]}")
            except TopicAlreadyExistsError:
                pass
        else:
            print("[kafka] Topics already exist")
        admin.close()

        # Produce messages
        producer = KafkaProducer(bootstrap_servers=KAFKA_SERVERS,
                                 value_serializer=lambda v: v.encode('utf-8'), acks='all')
        total = 0
        for topic, generator in topics_config.items():
            for _ in range(KAFKA_MESSAGES):
                producer.send(topic, value=generator())
                total += 1
            producer.flush()
            print(f"[kafka] ✅ {topic}: {KAFKA_MESSAGES} messages")
        producer.close()
        print(f"[kafka] ✅ {total} total messages produced")

    except Exception as e:
        print(f"[kafka] ❌ Error: {sanitize(str(e))}")
        raise


# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    print("=" * 60)
    print("  Poirot DSPM — Demo Data Setup")
    print("=" * 60)

    errors = []

    # MySQL
    if wait_for_mysql():
        try:
            setup_mysql()
        except Exception:
            errors.append("mysql")
    else:
        print("[mysql] ❌ Could not connect after retries")
        errors.append("mysql")

    # S3
    if wait_for_s3():
        try:
            setup_s3()
        except Exception:
            errors.append("s3")
    else:
        print("[s3] ❌ Could not connect after retries")
        errors.append("s3")

    # Kafka
    if wait_for_kafka():
        try:
            setup_kafka()
        except Exception:
            errors.append("kafka")
    else:
        print("[kafka] ❌ Could not connect after retries")
        errors.append("kafka")

    # Write source configs to shared volume so scanner auto-discovers them
    sources_dir = '/app/sources'
    try:
        os.makedirs(sources_dir, exist_ok=True)
        lines = []
        if 'mysql' not in errors:
            lines.append(f'SOURCE_MYSQL_POC_MYSQL={json.dumps({"host": MYSQL_HOST, "port": MYSQL_PORT, "user": MYSQL_USER, "password": MYSQL_PASSWORD, "database": MYSQL_DATABASE})}')
        if 's3' not in errors:
            lines.append(f'SOURCE_S3_POC_BUCKET={json.dumps({"access_key": S3_ACCESS_KEY or "test", "secret_key": S3_SECRET_KEY or "test", "bucket_name": S3_BUCKET, "endpoint_url": S3_ENDPOINT, "region": S3_REGION})}')
        if 'kafka' not in errors:
            lines.append(f'SOURCE_KAFKA_DEMO={json.dumps({"bootstrap_servers": KAFKA_SERVERS, "topics": "transactions,employee_data,app_logs", "max_messages": "500", "group_id": "poirot-scanner"})}')
        if lines:
            with open(os.path.join(sources_dir, 'demo.env'), 'w') as f:
                f.write('\n'.join(lines) + '\n')
            print(f"[sources] ✅ Registered {len(lines)} demo sources in {sources_dir}/demo.env")
    except Exception as e:
        print(f"[sources] ⚠️  Could not write source configs: {sanitize(str(e))}")

    print("=" * 60)
    if errors:
        print(f"  Setup completed with errors in: {', '.join(errors)}")
    else:
        print("  ✅ All demo data ready. Run a scan from the dashboard.")
    print("=" * 60)

    if errors:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
