"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Database, Cloud, Radio, HardDrive, BookOpen,
  Terminal, AlertTriangle, CheckCircle, ChevronRight,
  ExternalLink, Server, CircleDot,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// ============================================================================
// CODE BLOCK
// ============================================================================

function CodeBlock({ code, lang = "json" }: { code: string; lang?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(code.trim());
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="relative group rounded-lg overflow-hidden border border-cyber-border bg-cyber-black my-3">
      <div className="flex items-center justify-between px-4 py-2 border-b border-cyber-border bg-cyber-panel">
        <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">{lang}</span>
        <button
          onClick={copy}
          className="text-[10px] text-muted-foreground hover:text-cyber-cyan transition-colors"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <pre className="p-4 text-sm font-mono text-green-400 overflow-x-auto leading-relaxed whitespace-pre">
        {code.trim()}
      </pre>
    </div>
  );
}

function Req() {
  return <Badge className="text-[10px] bg-red-500/10 text-red-400 border-red-500/30 ml-1">Required</Badge>;
}
function Opt() {
  return <Badge className="text-[10px] bg-muted/20 text-muted-foreground border-cyber-border ml-1">Optional</Badge>;
}

// ============================================================================
// SECTION WRAPPER
// ============================================================================

function Section({ id, icon, title, color, children }: {
  id: string; icon: React.ReactNode; title: string; color: string; children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="p-2 rounded-lg border" style={{ color, borderColor: `${color}40`, background: `${color}15` }}>
          {icon}
        </div>
        <h2 className="text-xl font-bold">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function FieldRow({ name, type, req, desc }: { name: string; type: string; req?: boolean; desc: string }) {
  return (
    <tr className="border-b border-cyber-border/40">
      <td className="py-2 pr-4 font-mono text-sm text-cyber-cyan whitespace-nowrap">
        {name}{req ? <Req /> : <Opt />}
      </td>
      <td className="py-2 pr-4 text-xs text-muted-foreground font-mono">{type}</td>
      <td className="py-2 text-sm text-muted-foreground">{desc}</td>
    </tr>
  );
}

// ============================================================================
// NAV SECTIONS
// ============================================================================

const NAV = [
  { id: "getting-started", label: "Getting Started",       icon: <BookOpen className="h-3.5 w-3.5" /> },
  { id: "mysql",           label: "MySQL",                  icon: <Server className="h-3.5 w-3.5" /> },
  { id: "oracle",          label: "Oracle DB",              icon: <CircleDot className="h-3.5 w-3.5" /> },
  { id: "s3",              label: "Amazon S3",              icon: <Cloud className="h-3.5 w-3.5" /> },
  { id: "kafka",           label: "Apache Kafka / MSK",     icon: <Radio className="h-3.5 w-3.5" /> },
  { id: "gdrive",          label: "Google Drive",           icon: <HardDrive className="h-3.5 w-3.5" /> },
  { id: "onedrive",        label: "Microsoft OneDrive",     icon: <Cloud className="h-3.5 w-3.5" /> },
  { id: "sharepoint",      label: "SharePoint Online",      icon: <Cloud className="h-3.5 w-3.5" /> },
  { id: "troubleshooting", label: "Troubleshooting",        icon: <AlertTriangle className="h-3.5 w-3.5" /> },
];

// ============================================================================
// PAGE
// ============================================================================

export default function DocsPage() {
  const [active, setActive] = useState("getting-started");

  const scrollTo = (id: string) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="flex gap-8 max-w-[1400px] mx-auto">

      {/* ── Left sticky nav ── */}
      <aside className="hidden lg:block w-56 shrink-0">
        <div className="sticky top-6 space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50 px-3 mb-3">
            Contents
          </p>
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => scrollTo(n.id)}
              className={cn(
                "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-all text-left",
                active === n.id
                  ? "bg-cyber-panel border border-cyber-cyan/20 text-cyber-cyan"
                  : "text-muted-foreground hover:text-foreground hover:bg-cyber-dark/50"
              )}
            >
              <span className={active === n.id ? "text-cyber-cyan" : "text-muted-foreground"}>{n.icon}</span>
              {n.label}
              {active === n.id && <ChevronRight className="h-3 w-3 ml-auto text-cyber-cyan" />}
            </button>
          ))}
        </div>
      </aside>

      {/* ── Main content ── */}
      <main className="flex-1 min-w-0 space-y-10 pb-16">

        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-3xl font-bold tracking-tight">Documentation</h1>
          <p className="text-muted-foreground mt-1">
            Configure data sources, scan settings, and integrations.
          </p>
        </motion.div>

        {/* ── GETTING STARTED ── */}
        <Section id="getting-started" icon={<BookOpen className="h-5 w-5" />} title="Getting Started" color="#00f0ff">
          <Card>
            <CardHeader><CardTitle className="text-base">Quick Start</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              <p>Clone the repo, configure your <code className="text-cyber-cyan">.env</code>, and start the stack:</p>
              <CodeBlock lang="bash" code={`
git clone https://github.com/safernandez666/poirot-public.git
cd poirot-public
cp .env.example .env
# Edit .env with your credentials
docker compose up -d
open http://localhost:8080
              `} />
              <p>For optional add-ons:</p>
              <CodeBlock lang="bash" code={`
# TheHive case management
docker compose --profile thehive up -d

# Redpanda + demo data (MySQL, S3, Kafka)
docker compose --profile demo up -d

# Local AI reports (Ollama)
docker compose --profile ollama up -d
              `} />
              <ol className="list-decimal list-inside space-y-2 pt-2">
                <li>Go to <span className="text-cyber-cyan font-mono">http://localhost:8080/sources</span> → Add your first data source</li>
                <li>Go to <span className="text-cyber-cyan font-mono">/scans</span> → click <strong>New Scan</strong></li>
                <li>Go to <span className="text-cyber-cyan font-mono">/alerts</span> to review findings</li>
              </ol>
            </CardContent>
          </Card>
        </Section>

        {/* ── MYSQL ── */}
        <Section id="mysql" icon={<Server className="h-5 w-5" />} title="MySQL" color="#3b82f6">
          <Card>
            <CardContent className="pt-6 space-y-5 text-sm text-muted-foreground">
              <p>Scans all tables in a MySQL database for sensitive data patterns.</p>
              <table className="w-full text-sm">
                <tbody>
                  <FieldRow name="host"         type="string" req  desc="Database hostname or IP" />
                  <FieldRow name="port"         type="number"      desc="Port (default: 3306)" />
                  <FieldRow name="database"     type="string" req  desc="Database name to scan" />
                  <FieldRow name="user"         type="string" req  desc="MySQL username" />
                  <FieldRow name="password"     type="string" req  desc="MySQL password" />
                  <FieldRow name="limit_start"  type="number"      desc="Row offset to start scanning from (default: 0)" />
                  <FieldRow name="limit_end"    type="number"      desc="Max rows per table (default: 10000)" />
                </tbody>
              </table>
              <CodeBlock code={`
SOURCE_MYSQL_PRODUCTION={"host":"db.internal","port":3306,"database":"appdb","user":"scanner","password":"s3cr3t","limit_end":50000}
              `} />
              <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <p className="text-xs">Use a read-only MySQL user with <code>SELECT</code> privilege only. Never use root.</p>
              </div>
              <CodeBlock lang="sql" code={`
CREATE USER 'poirot_scanner'@'%' IDENTIFIED BY 'strong_password';
GRANT SELECT ON mydb.* TO 'poirot_scanner'@'%';
FLUSH PRIVILEGES;
              `} />
            </CardContent>
          </Card>
        </Section>

        {/* ── ORACLE ── */}
        <Section id="oracle" icon={<CircleDot className="h-5 w-5" />} title="Oracle Database" color="#f80000">
          <Card>
            <CardContent className="pt-6 space-y-5 text-sm text-muted-foreground">
              <p>
                Scans all accessible tables in an Oracle schema for sensitive data patterns.
                Uses <strong>python-oracledb</strong> in Thin mode — no Oracle Instant Client required.
              </p>
              <table className="w-full text-sm">
                <tbody>
                  <FieldRow name="host"         type="string" req  desc="Oracle hostname or IP" />
                  <FieldRow name="port"         type="number"      desc="Listener port (default: 1521)" />
                  <FieldRow name="service_name" type="string"      desc="Oracle service name (e.g. ORCL, PDB1) — use this OR sid" />
                  <FieldRow name="sid"          type="string"      desc="Oracle SID — alternative to service_name" />
                  <FieldRow name="user"         type="string" req  desc="Oracle username" />
                  <FieldRow name="password"     type="string" req  desc="Oracle password" />
                  <FieldRow name="schema"       type="string"      desc="Schema to scan (defaults to the connecting user)" />
                  <FieldRow name="limit_rows"   type="number"      desc="Max rows per table (default: 5000)" />
                </tbody>
              </table>
              <CodeBlock code={`
# Connect via service name (recommended)
SOURCE_ORACLE_PROD={"host":"oracle.internal","port":1521,"service_name":"ORCL","user":"scanner","password":"s3cr3t","schema":"APP_SCHEMA","limit_rows":10000}

# Connect via SID (legacy)
SOURCE_ORACLE_XE={"host":"localhost","port":1521,"sid":"XE","user":"system","password":"oracle"}
              `} />
              <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <p className="text-xs">
                  Use a dedicated read-only Oracle user. Grant only <code>CREATE SESSION</code> and{" "}
                  <code>SELECT ANY TABLE</code> (or grant <code>SELECT</code> on individual tables).
                </p>
              </div>
              <CodeBlock lang="sql" code={`
-- Create a minimal read-only scanner user
CREATE USER poirot_scanner IDENTIFIED BY strong_password;
GRANT CREATE SESSION TO poirot_scanner;

-- Option A: grant access to all tables (easier, less secure)
GRANT SELECT ANY TABLE TO poirot_scanner;

-- Option B: grant table-by-table (more secure)
GRANT SELECT ON app_schema.users TO poirot_scanner;
GRANT SELECT ON app_schema.orders TO poirot_scanner;
              `} />
            </CardContent>
          </Card>
        </Section>

        {/* ── S3 ── */}
        <Section id="s3" icon={<Cloud className="h-5 w-5" />} title="Amazon S3 / S3-Compatible" color="#f97316">
          <Card>
            <CardContent className="pt-6 space-y-5 text-sm text-muted-foreground">
              <p>Downloads and scans text files from any S3-compatible bucket. Supports AWS S3, LocalStack, MinIO, Wasabi, and more.</p>

              <h3 className="font-semibold text-foreground pt-2">Auth Method A — Access Key / Secret Key</h3>
              <table className="w-full text-sm">
                <tbody>
                  <FieldRow name="bucket_name"  type="string" req  desc="Bucket name to scan" />
                  <FieldRow name="access_key"   type="string" req  desc="AWS Access Key ID" />
                  <FieldRow name="secret_key"   type="string" req  desc="AWS Secret Access Key" />
                  <FieldRow name="aws_region"   type="string"      desc="AWS region (default: us-east-1)" />
                  <FieldRow name="endpoint_url" type="string"      desc="Custom endpoint for S3-compatible services" />
                </tbody>
              </table>
              <CodeBlock code={`
# AWS S3
SOURCE_S3_PROD={"bucket_name":"my-data-bucket","access_key":"AKIA...","secret_key":"...","aws_region":"us-east-1"}

# LocalStack (demo)
SOURCE_S3_LOCAL={"bucket_name":"poc-bucket","access_key":"test","secret_key":"test","endpoint_url":"http://localstack:4566"}

# MinIO
SOURCE_S3_MINIO={"bucket_name":"sensitive","access_key":"minioadmin","secret_key":"minioadmin","endpoint_url":"http://minio:9000"}
              `} />

              <h3 className="font-semibold text-foreground pt-2">Auth Method B — IAM Role (no keys needed)</h3>
              <p>When running on EC2, ECS, or Lambda with an IAM role attached, credentials are resolved automatically.</p>
              <table className="w-full text-sm">
                <tbody>
                  <FieldRow name="bucket_name"  type="string" req  desc="Bucket name to scan" />
                  <FieldRow name="auth_method"  type="string" req  desc={`Set to "iam_role"`} />
                  <FieldRow name="aws_region"   type="string"      desc="AWS region (default: us-east-1)" />
                </tbody>
              </table>
              <CodeBlock code={`
SOURCE_S3_PROD={"bucket_name":"my-data-bucket","auth_method":"iam_role","aws_region":"us-east-1"}
              `} />

              <h3 className="font-semibold text-foreground pt-2">Minimum IAM Policy</h3>
              <CodeBlock lang="json" code={`
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["s3:GetObject","s3:ListBucket"],
    "Resource": [
      "arn:aws:s3:::my-data-bucket",
      "arn:aws:s3:::my-data-bucket/*"
    ]
  }]
}
              `} />
            </CardContent>
          </Card>
        </Section>

        {/* ── KAFKA ── */}
        <Section id="kafka" icon={<Radio className="h-5 w-5" />} title="Apache Kafka / AWS MSK" color="#ff6b35">
          <Card>
            <CardContent className="pt-6 space-y-5 text-sm text-muted-foreground">
              <p>
                Tails the last N messages from each topic and scans for sensitive data.
                Works with Apache Kafka, Redpanda, and AWS MSK.
              </p>
              <table className="w-full text-sm">
                <tbody>
                  <FieldRow name="bootstrap_servers" type="string" req  desc="Comma-separated broker addresses (host:port)" />
                  <FieldRow name="topics"            type="string" req  desc="Comma-separated topic names to scan" />
                  <FieldRow name="max_messages"      type="number"      desc="Max messages to read per scan (default: 1000)" />
                  <FieldRow name="group_id"          type="string"      desc="Consumer group ID (default: poirot-scanner)" />
                  <FieldRow name="sasl_mechanism"    type="string"      desc="none | PLAIN | SCRAM-SHA-256 | SCRAM-SHA-512 | IAM" />
                  <FieldRow name="security_protocol" type="string"      desc="PLAINTEXT | SASL_PLAINTEXT | SASL_SSL | SSL" />
                  <FieldRow name="username"          type="string"      desc="SASL username (not needed for IAM)" />
                  <FieldRow name="password"          type="string"      desc="SASL password (not needed for IAM)" />
                  <FieldRow name="aws_region"        type="string"      desc="AWS region — required for IAM auth" />
                </tbody>
              </table>

              <h3 className="font-semibold text-foreground pt-2">Redpanda / local Kafka (no auth)</h3>
              <CodeBlock code={`
SOURCE_KAFKA_DEMO={"bootstrap_servers":"redpanda:9092","topics":"transactions,logs","max_messages":"500"}
              `} />

              <h3 className="font-semibold text-foreground pt-2">AWS MSK — SASL/SCRAM (port 9096)</h3>
              <CodeBlock code={`
SOURCE_KAFKA_MSK={"bootstrap_servers":"b-1.cluster.xxx.kafka.us-east-1.amazonaws.com:9096","topics":"orders,events","sasl_mechanism":"SCRAM-SHA-512","security_protocol":"SASL_SSL","username":"my-user","password":"my-pass"}
              `} />

              <h3 className="font-semibold text-foreground pt-2">AWS MSK — IAM Auth (port 9098)</h3>
              <p>Uses the IAM role or AWS credentials in the environment — no username/password needed.</p>
              <CodeBlock code={`
SOURCE_KAFKA_MSK={"bootstrap_servers":"b-1.cluster.xxx.kafka.us-east-1.amazonaws.com:9098","topics":"orders","sasl_mechanism":"IAM","aws_region":"us-east-1"}
              `} />
            </CardContent>
          </Card>
        </Section>

        {/* ── GOOGLE DRIVE ── */}
        <Section id="gdrive" icon={<HardDrive className="h-5 w-5" />} title="Google Drive" color="#22c55e">
          <Card>
            <CardContent className="pt-6 space-y-5 text-sm text-muted-foreground">
              <p>Scans files in Google Drive for sensitive data. Requires a Google Cloud service account or OAuth credentials.</p>

              <h3 className="font-semibold text-foreground">Setup — Google Cloud Console</h3>
              <ol className="list-decimal list-inside space-y-2">
                <li>Go to <a href="https://console.cloud.google.com" target="_blank" rel="noreferrer" className="text-cyber-cyan inline-flex items-center gap-1 hover:underline">console.cloud.google.com <ExternalLink className="h-3 w-3" /></a></li>
                <li>Create a project (or select existing)</li>
                <li>Enable the <strong>Google Drive API</strong></li>
                <li>Go to <em>APIs &amp; Services → Credentials → Create credentials → OAuth 2.0 Client ID</em></li>
                <li>Application type: <strong>Desktop app</strong></li>
                <li>Download the JSON file and copy it into the container at e.g. <code className="text-cyber-cyan">/app/credentials/gdrive.json</code></li>
              </ol>

              <table className="w-full text-sm pt-2">
                <tbody>
                  <FieldRow name="credentials_file" type="string" req  desc="Path to the OAuth JSON credentials file inside the container" />
                  <FieldRow name="folder_name"       type="string"      desc="Name of the Drive folder to scan (empty = all files)" />
                </tbody>
              </table>
              <CodeBlock code={`
SOURCE_GDRIVE_COMPANY={"credentials_file":"/app/credentials/gdrive.json","folder_name":"Sensitive Documents"}
              `} />
              <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400">
                <CheckCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <p className="text-xs">On first run, a browser authentication flow is required. After that, the token is cached automatically.</p>
              </div>
            </CardContent>
          </Card>
        </Section>

        {/* ── ONEDRIVE ── */}
        <Section id="onedrive" icon={<Cloud className="h-5 w-5" />} title="Microsoft OneDrive" color="#0ea5e9">
          <Card>
            <CardContent className="pt-6 space-y-5 text-sm text-muted-foreground">
              <p>Scans files in OneDrive / SharePoint using Microsoft Graph API.</p>

              <h3 className="font-semibold text-foreground">Setup — Azure Portal</h3>
              <ol className="list-decimal list-inside space-y-2">
                <li>Go to <a href="https://portal.azure.com" target="_blank" rel="noreferrer" className="text-cyber-cyan inline-flex items-center gap-1 hover:underline">portal.azure.com <ExternalLink className="h-3 w-3" /></a></li>
                <li><em>Azure Active Directory → App registrations → New registration</em></li>
                <li>Name: <strong>Poirot Scanner</strong>, Supported account types: <em>Single tenant</em></li>
                <li>Go to <em>API permissions → Add permission → Microsoft Graph → Delegated</em></li>
                <li>Add: <code className="text-cyber-cyan">Files.Read.All</code>, <code className="text-cyber-cyan">Sites.Read.All</code></li>
                <li>Go to <em>Certificates &amp; secrets → New client secret</em> — copy the value</li>
                <li>Note the <strong>Application (client) ID</strong> and <strong>Directory (tenant) ID</strong></li>
              </ol>

              <table className="w-full text-sm pt-2">
                <tbody>
                  <FieldRow name="client_id"     type="string" req  desc="Azure App Application (client) ID" />
                  <FieldRow name="tenant_id"     type="string" req  desc="Azure Directory (tenant) ID" />
                  <FieldRow name="client_secret" type="string" req  desc="Azure App client secret value" />
                  <FieldRow name="refresh_token" type="string"      desc="OAuth refresh token (obtained on first run)" />
                  <FieldRow name="folder_path"   type="string"      desc="Subfolder path to limit the scan (empty = root)" />
                </tbody>
              </table>
              <CodeBlock code={`
SOURCE_ONEDRIVE_CORP={"client_id":"xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx","tenant_id":"xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx","client_secret":"your~secret","folder_path":"Finance/Reports"}
              `} />
              <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400">
                <CheckCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <p className="text-xs">On first run, a browser authentication flow generates the refresh token. It is then cached automatically.</p>
              </div>
            </CardContent>
          </Card>
        </Section>

        {/* ── SHAREPOINT ── */}
        <Section id="sharepoint" icon={<Cloud className="h-5 w-5" />} title="SharePoint Online" color="#038387">
          <Card>
            <CardContent className="pt-6 space-y-5 text-sm text-muted-foreground">
              <p>
                Scans document libraries in SharePoint Online sites for sensitive data using Microsoft Graph API
                with <strong>app-only authentication</strong> (client credentials). Completely independent of the OneDrive scanner.
              </p>

              <h3 className="font-semibold text-foreground">Setup — Azure Portal</h3>
              <ol className="list-decimal list-inside space-y-2">
                <li>Go to <a href="https://portal.azure.com" target="_blank" rel="noreferrer" className="text-cyber-cyan inline-flex items-center gap-1 hover:underline">portal.azure.com <ExternalLink className="h-3 w-3" /></a></li>
                <li><em>Azure Active Directory &rarr; App registrations &rarr; New registration</em></li>
                <li>Name: <strong>Poirot SharePoint Scanner</strong>, Supported account types: <em>Single tenant</em></li>
                <li>Go to <em>API permissions &rarr; Add permission &rarr; Microsoft Graph &rarr; Application</em></li>
                <li>Add: <code className="text-cyber-cyan">Sites.Read.All</code></li>
                <li>Click <strong>Grant admin consent</strong> for your organization</li>
                <li>Go to <em>Certificates &amp; secrets &rarr; New client secret</em> — copy the value</li>
                <li>Note the <strong>Application (client) ID</strong> and <strong>Directory (tenant) ID</strong></li>
              </ol>

              <table className="w-full text-sm pt-2">
                <tbody>
                  <FieldRow name="site_url"      type="string" req  desc="Full SharePoint site URL (e.g. https://company.sharepoint.com/sites/ProjectName)" />
                  <FieldRow name="client_id"     type="string" req  desc="Azure App Application (client) ID" />
                  <FieldRow name="client_secret" type="string" req  desc="Azure App client secret value" />
                  <FieldRow name="tenant_id"     type="string" req  desc="Azure Directory (tenant) ID" />
                  <FieldRow name="folder_path"   type="string"      desc="Subfolder path to limit the scan (empty = entire library)" />
                  <FieldRow name="drive_name"    type="string"      desc="Document library name (empty = default library)" />
                </tbody>
              </table>
              <CodeBlock code={`
SOURCE_SHAREPOINT_MYSITE={"client_id":"xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx","client_secret":"your~secret","tenant_id":"xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx","site_url":"https://company.sharepoint.com/sites/ProjectName"}
              `} />
              <CodeBlock code={`
# Scan a specific folder in a named document library
SOURCE_SHAREPOINT_FINANCE={"client_id":"...","client_secret":"...","tenant_id":"...","site_url":"https://company.sharepoint.com/sites/Finance","folder_path":"Reports/2024","drive_name":"Shared Documents"}
              `} />
              <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <p className="text-xs">
                  SharePoint uses <strong>Application</strong> permissions (not Delegated). Admin consent is required.
                  The app will have read access to all sites in the tenant — scope with <code>site_url</code> and <code>folder_path</code>.
                </p>
              </div>
            </CardContent>
          </Card>
        </Section>

        {/* ── TROUBLESHOOTING ── */}
        <Section id="troubleshooting" icon={<AlertTriangle className="h-5 w-5" />} title="Troubleshooting" color="#eab308">
          <div className="space-y-4">
            {[
              {
                title: "Connection refused / timeout",
                items: [
                  "Check the hostname — inside Docker, use the service name (e.g. hawk-mysql), not localhost",
                  "Verify the port is correct and the service is running",
                  "Check firewall rules and security groups",
                  "For AWS services, ensure the scanner is in the same VPC or has appropriate network access",
                ],
              },
              {
                title: "Authentication failures",
                items: [
                  "Double-check credentials — special characters in passwords need escaping in JSON strings",
                  "For S3: verify the IAM user/role has s3:GetObject and s3:ListBucket permissions",
                  "For MSK IAM: ensure the IAM role is attached to the EC2/ECS task",
                  "For MySQL: verify the user has SELECT privilege on the target database",
                ],
              },
              {
                title: "No findings returned",
                items: [
                  "Check fingerprint.yml — patterns must be valid regexes",
                  "S3 only scans text files (.json, .csv, .log, .txt, etc.) — binary files are skipped",
                  "S3 skips files larger than 10 MB",
                  "Kafka: check that topics exist and contain messages",
                  "MySQL: check limit_end — if set too low, some rows may be skipped",
                ],
              },
              {
                title: "Scan hangs or never completes",
                items: [
                  "Kafka: ensure bootstrap_servers is reachable from inside the container",
                  "Large S3 buckets: consider limiting scope with folder prefixes",
                  "Check scanner logs: docker logs hawk-scanner",
                ],
              },
            ].map((block) => (
              <Card key={block.title}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-amber-400">{block.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-1.5">
                    {block.items.map((item, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                        <ChevronRight className="h-4 w-4 text-amber-400/60 mt-0.5 shrink-0" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
            <div className="flex items-center gap-2 p-4 rounded-lg border border-cyber-border bg-cyber-panel text-sm text-muted-foreground">
              <Terminal className="h-4 w-4 text-cyber-cyan shrink-0" />
              <span>Still stuck? Open an issue on </span>
              <a
                href="https://github.com/safernandez666/poirot-public/issues"
                target="_blank"
                rel="noreferrer"
                className="text-cyber-cyan hover:underline inline-flex items-center gap-1"
              >
                GitHub Issues <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </Section>

      </main>
    </div>
  );
}
