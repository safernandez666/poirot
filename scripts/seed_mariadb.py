#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Script para poblar MariaDB con datos sintéticos sensibles.

Uso:
    python scripts/seed_mariadb.py
"""

import os
import random
import time

# ─── Configuración de MariaDB ────────────────────────────────────────────────

DB_HOST = os.environ.get('DB_HOST', '192.168.1.20')
DB_PORT = int(os.environ.get('DB_PORT', 3306))
DB_USER = os.environ.get('DB_USER', 'root')
DB_PASSWORD = os.environ.get('DB_PASSWORD', '***REMOVED***')
DB_NAME = os.environ.get('DB_NAME', 'poidb')

# ─── Generadores de datos sintéticos ──────────────────────────────────────────

def fake_cc():
    """Genera número de tarjeta de crédito fake"""
    return f"4{random.randint(100,999)}-{random.randint(1000,9999)}-{random.randint(1000,9999)}-{random.randint(1000,9999)}"

def fake_ssn():
    """Genera SSN fake"""
    return f"{random.randint(100,999)}-{random.randint(10,99)}-{random.randint(1000,9999)}"

def fake_email():
    """Genera email fake"""
    names = ["alice", "bob", "carol", "dave", "eve", "frank", "grace", "henry", "iris"]
    domains = ["example.com", "test.org", "demo.net", "company.io", "mail.com"]
    return f"{random.choice(names)}{random.randint(1,999)}@{random.choice(domains)}"

def fake_phone():
    """Genera teléfono fake"""
    return f"+1-{random.randint(200,999)}-{random.randint(100,999)}-{random.randint(1000,9999)}"

def fake_aws_key():
    """Genera AWS Access Key fake"""
    chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    return "AKIA" + "".join(random.choices(chars, k=16))

def fake_aws_secret():
    """Genera AWS Secret Key fake"""
    chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/"
    return "".join(random.choices(chars, k=40))

def fake_iban():
    """Genera IBAN fake"""
    return f"GB{random.randint(10,99)}BARC{random.randint(10000000,99999999):08d}{random.randint(10000000,99999999):08d}"

def fake_bitcoin():
    """Genera dirección bitcoin fake"""
    return random.choice([
        "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
        "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
        "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2"
    ])

def fake_jwt():
    """JWT de ejemplo"""
    return "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"

def fake_password():
    """Genera password fake"""
    return random.choice(["hunter2", "P@ssw0rd!", "SecretABC123", "Tr0ub4dor&3", "***REMOVED***", "Admin123!"])

# ─── Funciones de base de datos ───────────────────────────────────────────────

def wait_for_db(retries=10, delay=2):
    """Espera a que MariaDB esté disponible"""
    import pymysql
    print(f"⏳ Esperando a MariaDB en {DB_HOST}:{DB_PORT}...")
    for attempt in range(1, retries + 1):
        try:
            conn = pymysql.connect(
                host=DB_HOST, port=DB_PORT,
                user=DB_USER, password=DB_PASSWORD,
                connect_timeout=3
            )
            conn.close()
            print(f"✅ Conectado después de {attempt} intento(s)")
            return True
        except Exception as e:
            print(f"   Intento {attempt}/{retries}: {e}")
            time.sleep(delay)
    return False

def create_database(cur):
    """Crea la base de datos si no existe"""
    cur.execute(f"CREATE DATABASE IF NOT EXISTS {DB_NAME}")
    cur.execute(f"USE {DB_NAME}")

def create_tables(cur):
    """Crea las tablas de ejemplo"""
    
    # Tabla de clientes
    cur.execute("""
        CREATE TABLE IF NOT EXISTS customers (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255),
            email VARCHAR(255),
            phone VARCHAR(50),
            ssn VARCHAR(20),
            card_number VARCHAR(50),
            api_key VARCHAR(255),
            notes TEXT
        )
    """)
    
    # Tabla de pagos
    cur.execute("""
        CREATE TABLE IF NOT EXISTS payments (
            id INT AUTO_INCREMENT PRIMARY KEY,
            customer_id INT,
            card_number VARCHAR(50),
            iban VARCHAR(60),
            amount DECIMAL(10,2),
            FOREIGN KEY (customer_id) REFERENCES customers(id)
        )
    """)
    
    # Tabla de usuarios
    cur.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(255),
            password VARCHAR(255),
            jwt_token TEXT,
            aws_key VARCHAR(100)
        )
    """)
    
    # Tabla de servidores
    cur.execute("""
        CREATE TABLE IF NOT EXISTS servers (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255),
            private_ip VARCHAR(50),
            ssh_key TEXT
        )
    """)
    
    # Tabla de transacciones
    cur.execute("""
        CREATE TABLE IF NOT EXISTS transactions (
            id INT AUTO_INCREMENT PRIMARY KEY,
            txn_id VARCHAR(50),
            customer_email VARCHAR(255),
            card_number VARCHAR(50),
            amount DECIMAL(10,2),
            status VARCHAR(20)
        )
    """)

def seed_data(cur, num_records=30):
    """Inserta datos sintéticos"""
    
    # Verificar si ya hay datos
    cur.execute("SELECT COUNT(*) FROM customers")
    if cur.fetchone()[0] > 0:
        print("⚠️  La base de datos ya tiene datos. Saltando...")
        return
    
    print(f"🌱 Insertando {num_records} registros por tabla...")
    
    private_key = """-----BEGIN RSA PRIVATE KEY-----
MIIEpQIBAAKCAQEA0Z3VS5JJcds3xfn/ygWyF8PbnGy0AHB7MhgwKVPSmwaFkYLv
F8X3xRjEXAMPLEKEYNOTREALFORSECURITYDEMOONLYPQIDAQAB
-----END RSA PRIVATE KEY-----"""
    
    for i in range(num_records):
        # Insertar cliente
        cur.execute(
            """INSERT INTO customers 
               (name, email, phone, ssn, card_number, api_key, notes) 
               VALUES (%s, %s, %s, %s, %s, %s, %s)""",
            (
                f"Cliente {i}",
                fake_email(),
                fake_phone(),
                fake_ssn(),
                fake_cc(),
                fake_aws_key(),
                fake_bitcoin()
            )
        )
        customer_id = cur.lastrowid
        
        # Insertar pago
        cur.execute(
            """INSERT INTO payments 
               (customer_id, card_number, iban, amount) 
               VALUES (%s, %s, %s, %s)""",
            (
                customer_id,
                fake_cc(),
                fake_iban(),
                round(random.uniform(10, 5000), 2)
            )
        )
        
        # Insertar usuario
        cur.execute(
            """INSERT INTO users 
               (username, password, jwt_token, aws_key) 
               VALUES (%s, %s, %s, %s)""",
            (
                f"usuario{i}",
                fake_password(),
                fake_jwt(),
                fake_aws_key()
            )
        )
        
        # Insertar servidor
        cur.execute(
            """INSERT INTO servers 
               (name, private_ip, ssh_key) 
               VALUES (%s, %s, %s)""",
            (
                f"srv{i}.internal",
                f"192.168.{random.randint(1,255)}.{random.randint(2,254)}",
                private_key if i % 5 == 0 else None  # Cada 5to tiene SSH key
            )
        )
        
        # Insertar transacción
        cur.execute(
            """INSERT INTO transactions 
               (txn_id, customer_email, card_number, amount, status) 
               VALUES (%s, %s, %s, %s, %s)""",
            (
                f"TXN{random.randint(100000,999999)}",
                fake_email(),
                fake_cc(),
                round(random.uniform(10, 10000), 2),
                random.choice(["completed", "pending", "failed"])
            )
        )
    
    print(f"✅ {num_records * 5} registros totales insertados")

def main():
    print("=" * 60)
    print("  Poirot - MariaDB Data Seeder")
    print("=" * 60)
    print(f"  Host: {DB_HOST}")
    print(f"  Base de datos: {DB_NAME}")
    print("=" * 60)
    
    if not wait_for_db():
        print("❌ No se pudo conectar a MariaDB")
        return 1
    
    try:
        import pymysql
        conn = pymysql.connect(
            host=DB_HOST,
            port=DB_PORT,
            user=DB_USER,
            password=DB_PASSWORD,
            charset='utf8mb4'
        )
        cur = conn.cursor()
        
        create_database(cur)
        create_tables(cur)
        seed_data(cur, num_records=30)
        
        conn.commit()
        cur.close()
        conn.close()
        
        print("=" * 60)
        print("  ✅ Datos generados exitosamente")
        print("  Ahora podés correr un scan desde el dashboard")
        print("=" * 60)
        
    except ImportError:
        print("❌ Error: pymysql no está instalado")
        print("   Instalar: pip install pymysql")
        return 1
    except Exception as e:
        print(f"❌ Error: {e}")
        return 1

if __name__ == '__main__':
    exit(main() or 0)
