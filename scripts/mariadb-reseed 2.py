#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Script para limpiar y regenerar datos sintéticos sensibles en MariaDB.

Uso:
    python scripts/mariadb-reseed.py

O con variables de entorno:
    DB_HOST=mariadb DB_USER=root DB_PASSWORD=secret python scripts/mariadb-reseed.py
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

# Cantidad de registros (default: 50)
NUM_RECORDS = int(os.environ.get('NUM_RECORDS', 50))

# ─── Generadores de datos sintéticos ──────────────────────────────────────────

def fake_cc():
    """Genera número de tarjeta de crédito fake (formato con guiones)"""
    return f"4{random.randint(100,999)}-{random.randint(1000,9999)}-{random.randint(1000,9999)}-{random.randint(1000,9999)}"

def fake_cc_mastercard():
    """Genera Mastercard fake"""
    return f"5{random.randint(1,5)}{random.randint(1000,9999)}{random.randint(1000,9999)}{random.randint(1000,9999)}"

def fake_cc_amex():
    """Genera American Express fake"""
    return f"3{random.choice([4,7])}{random.randint(1000000000000,9999999999999)}"

def fake_ssn():
    """Genera SSN fake"""
    return f"{random.randint(100,999)}-{random.randint(10,99)}-{random.randint(1000,9999)}"

def fake_email():
    """Genera email fake"""
    names = ["alice", "bob", "carol", "dave", "eve", "frank", "grace", "henry", "iris", "jack", "kate", "liam"]
    domains = ["example.com", "test.org", "demo.net", "company.io", "mail.com", "gmail.com", "yahoo.com"]
    return f"{random.choice(names)}{random.randint(1,999)}@{random.choice(domains)}"

def fake_phone():
    """Genera teléfono fake"""
    return f"+1-{random.randint(200,999)}-{random.randint(100,999)}-{random.randint(1000,9999)}"

def fake_phone_intl():
    """Genera teléfono internacional fake"""
    return f"+{random.choice([34,44,49,33,39])}-{random.randint(100,999)}-{random.randint(100,999)}-{random.randint(100,999)}"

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

def fake_ethereum():
    """Genera dirección ethereum fake"""
    return "0x71C7656EC7ab88b098defB751B7401B5f6d8976F"

def fake_jwt():
    """JWT de ejemplo"""
    return "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"

def fake_password():
    """Genera password fake"""
    return random.choice(["hunter2", "P@ssw0rd!", "SecretABC123", "Tr0ub4dor&3", "***REMOVED***", "Admin123!", "Password1", "Qwerty123!"])

def fake_private_key():
    """Genera private key fake"""
    return """-----BEGIN RSA PRIVATE KEY-----
MIIEpAIBAAKCAQEA2Z3VS5JJcds3xfn/ygWyF8PbnGy0AHB7MhgwKVPSmwaFkYLv
F8X3xRjEXAMPLEKEYNOTREALFORSECURITYDEMOONLY1PQIDAQAB
-----END RSA PRIVATE KEY-----"""

def fake_api_key():
    """Genera API key genérica"""
    return "".join(random.choices("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", k=32))

def fake_url_with_creds():
    """Genera URL con credenciales"""
    return f"https://user{random.randint(1,100)}:pass{random.randint(100,999)}@api.example.com/data"

def fake_private_ip():
    """Genera IP privada fake"""
    return f"192.168.{random.randint(1,255)}.{random.randint(2,254)}"

def fake_db_password():
    """Genera contraseña de base de datos fake"""
    return f"DB_P@ss{random.randint(1000,9999)}!"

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

def drop_and_create_database(cur):
    """Elimina y recrea la base de datos"""
    print(f"🗑️  Eliminando base de datos {DB_NAME} si existe...")
    cur.execute(f"DROP DATABASE IF EXISTS {DB_NAME}")
    print(f"📦 Creando base de datos {DB_NAME}...")
    cur.execute(f"CREATE DATABASE {DB_NAME}")
    cur.execute(f"USE {DB_NAME}")

def create_tables(cur):
    """Crea las tablas de ejemplo"""
    print("📋 Creando tablas...")
    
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
            amount DECIMAL(10,2)
        )
    """)
    
    # Tabla de usuarios
    cur.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(255),
            password VARCHAR(255),
            jwt_token TEXT,
            aws_key VARCHAR(100),
            api_secret VARCHAR(255)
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
    
    # Tabla de configuración (con secretos)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS config (
            id INT AUTO_INCREMENT PRIMARY KEY,
            service_name VARCHAR(255),
            db_password VARCHAR(255),
            api_endpoint VARCHAR(500),
            api_key VARCHAR(255),
            aws_secret VARCHAR(255)
        )
    """)
    
    # Tabla de empleados
    cur.execute("""
        CREATE TABLE IF NOT EXISTS employees (
            id INT AUTO_INCREMENT PRIMARY KEY,
            full_name VARCHAR(255),
            email VARCHAR(255),
            phone VARCHAR(50),
            ssn VARCHAR(20),
            salary DECIMAL(12,2),
            iban VARCHAR(60)
        )
    """)

def seed_data(cur, num_records=50):
    """Inserta datos sintéticos"""
    print(f"🌱 Insertando {num_records} registros por tabla...")
    
    for i in range(num_records):
        # Insertar cliente
        cur.execute(
            """INSERT INTO customers 
               (name, email, phone, ssn, card_number, api_key, notes) 
               VALUES (%s, %s, %s, %s, %s, %s, %s)""",
            (
                f"Cliente {i}",
                fake_email(),
                random.choice([fake_phone(), fake_phone_intl()]),
                fake_ssn(),
                random.choice([fake_cc(), fake_cc_mastercard(), fake_cc_amex()]),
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
                random.choice([fake_cc(), fake_cc_mastercard()]),
                fake_iban(),
                round(random.uniform(10, 5000), 2)
            )
        )
        
        # Insertar usuario
        cur.execute(
            """INSERT INTO users 
               (username, password, jwt_token, aws_key, api_secret) 
               VALUES (%s, %s, %s, %s, %s)""",
            (
                f"usuario{i}",
                fake_password(),
                fake_jwt(),
                fake_aws_key(),
                fake_aws_secret()
            )
        )
        
        # Insertar servidor (solo algunos con SSH key)
        cur.execute(
            """INSERT INTO servers 
               (name, private_ip, ssh_key) 
               VALUES (%s, %s, %s)""",
            (
                f"srv{i}.internal",
                fake_private_ip(),
                fake_private_key() if i % 5 == 0 else None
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
        
        # Insertar configuración (con secretos)
        cur.execute(
            """INSERT INTO config 
               (service_name, db_password, api_endpoint, api_key, aws_secret) 
               VALUES (%s, %s, %s, %s, %s)""",
            (
                f"service{i}",
                fake_db_password(),
                fake_url_with_creds(),
                fake_api_key(),
                fake_aws_secret()
            )
        )
        
        # Insertar empleado
        cur.execute(
            """INSERT INTO employees 
               (full_name, email, phone, ssn, salary, iban) 
               VALUES (%s, %s, %s, %s, %s, %s)""",
            (
                f"Empleado {i} Apellido{i}",
                fake_email(),
                fake_phone(),
                fake_ssn(),
                round(random.uniform(30000, 150000), 2),
                fake_iban()
            )
        )
    
    print(f"✅ {num_records * 7} registros totales insertados ({num_records} × 7 tablas)")

def main():
    print("=" * 60)
    print("  Poirot - MariaDB Data Reset & Generator")
    print("=" * 60)
    print(f"  Host: {DB_HOST}")
    print(f"  Base de datos: {DB_NAME}")
    print(f"  Registros por tabla: {NUM_RECORDS}")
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
        
        drop_and_create_database(cur)
        create_tables(cur)
        seed_data(cur, num_records=NUM_RECORDS)
        
        conn.commit()
        cur.close()
        conn.close()
        
        print("=" * 60)
        print("  ✅ Datos regenerados exitosamente")
        print("  Tablas creadas:")
        print("    - customers (tarjetas, SSNs, emails)")
        print("    - payments (tarjetas, IBANs)")
        print("    - users (passwords, JWTs, AWS keys)")
        print("    - servers (IPs privadas, SSH keys)")
        print("    - transactions (emails, tarjetas)")
        print("    - config (passwords DB, URLs con creds, AWS secrets)")
        print("    - employees (SSNs, IBANs, emails)")
        print("=" * 60)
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
