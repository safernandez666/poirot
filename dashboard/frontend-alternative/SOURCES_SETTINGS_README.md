# Sources y Settings Pages - Mejoradas

## 📁 Archivos Generados

```
frontend-alternative/
├── SOURCES_PAGE_IMPROVED.tsx      ← Página de Data Sources (22KB)
├── SETTINGS_PAGE_IMPROVED.tsx     ← Página de Settings (23KB)
└── SOURCES_SETTINGS_README.md     ← Este archivo
```

---

## 🎨 SOURCES PAGE

### Vista General
```
┌─────────────────────────────────────────────────────────────────────┐
│  Data Sources                                 [Refresh] [+ Add]      │
├─────────────────────────────────────────────────────────────────────┤
│  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐                        │
│  │   4    │ │   2    │ │   1    │ │  185   │   ← Stats cards       │
│  │Total   │ │Connected│ │ Errors │ │Alerts  │                        │
│  └────────┘ └────────┘ └────────┘ └────────┘                        │
├─────────────────────────────────────────────────────────────────────┤
│  ┌────────────────────────────────────────────────────────────────┐ │
│  ││ 🗄️  production-db              ● Connected                    │ │
│  ││      MySQL                                                  │ │
│  │├─────────────────────────────────────────────────────────────┤ │
│  ││ ┌─────────────┐ ┌─────────────┐ ┌─────────────┐             │ │
│  ││ │ Status Check│ │   Alerts    │ │  Last Scan  │             │ │
│  ││ │  2 min ago  │ │ 45 found    │ │ 10 min ago  │             │ │
│  ││ └─────────────┘ └─────────────┘ └─────────────┘             │ │
│  ││ [Show config →]  [Test]              [Scan] [🗑️]             │ │
│  │└─────────────────────────────────────────────────────────────┘ │
│  └────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────┘
```

### Features

#### 1. **Source Cards**
- **Barra de estado** en el borde izquierdo (verde/amarillo/rojo)
- **Icono animado** según tipo (MySQL=🗄️, S3=☁️, etc.)
- **3 stat boxes**: Status Check, Alerts, Last Scan
- **Config expandible** con animación
- **Acciones**: Test, Scan, Delete
- **Glow al hover** con color del tipo

#### 2. **Stats Cards**
```
Total Sources | Connected | Errors | Total Alerts
```
Con glow effect y colores distintivos.

#### 3. **Modal Add Source (2 steps)**
```
Step 1: Select Type
┌──────────────┐ ┌──────────────┐
│   ☁️ S3      │ │   🗄️ MySQL   │
│              │ │              │
│ S3 Buckets   │ │ Relational   │
└──────────────┘ └──────────────┘

Step 2: Configuration
[Source Name    ]
[Host           ]
[Port           ]
[Username       ]
[Password       ]
```

---

## ⚙️ SETTINGS PAGE

### Vista General
```
┌─────────────────────────────────────────────────────────────────────┐
│  Settings                                                           │
├─────────────────────────────────────────────────────────────────────┤
│  [General] [Notifications] [System]        ← Tabs                   │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌─ Appearance ──────────────────────────────────────────────────┐ │
│  │ ⏱️  Auto Refresh                    [Toggle ON]               │ │
│  │     Automatically refresh dashboard data                       │ │
│  │                                                                │ │
│  │ 🔄  Refresh Interval      [30    ] seconds                     │ │
│  │     How often to refresh data                                  │ │
│  │                                                                │ │
│  │ ⚙️  Compact View                    [Toggle OFF]               │ │
│  │     Show more information with less spacing                    │ │
│  └────────────────────────────────────────────────────────────────┘ │
│                                                                     │
│  ┌─ Security ────────────────────────────────────────────────────┐ │
│  │ ⚠️  Minimum Severity    [Medium ▼]                            │ │
│  │     Only show alerts above this severity                       │ │
│  │                                                                │ │
│  │ 🛡️  Auto-escalate Critical         [Toggle ON]                │ │
│  │     Automatically escalate critical alerts                     │ │
│  └────────────────────────────────────────────────────────────────┘ │
│                                                                     │
│                                                      [Save Changes] │
└─────────────────────────────────────────────────────────────────────┘
```

### Tabs

#### 1. **General**
- **Appearance**: Auto refresh, refresh interval, compact view
- **Security**: Min severity, auto-escalate, encryption
- Toggle switches con animación
- Inputs para valores numéricos

#### 2. **Notifications**
```
┌─ Notification Channels ──────────────────────────────────────────┐
│                                                                  │
│  ┌─ 💬 Slack Security Channel        ● Connected    [Toggle ON] │
│  │   Tested 2 min ago                                           │
│  │   webhook: https://hooks.slack.com/...                      │
│  └──────────────────────────────────────────────────────────────┘│
│                                                                  │
│  ┌─ 📧 Security Team Email           ● Connected    [Toggle ON] │
│  │   Tested 1 hour ago                                          │
│  └──────────────────────────────────────────────────────────────┘│
│                                                                  │
│  ┌─ 🛡️ TheHive Integration         ○ Not Configured [Toggle OFF]│
│  └──────────────────────────────────────────────────────────────┘│
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

- Cards por canal con icono y color
- Status indicator (connected/error/not_configured)
- Botón Test + Toggle
- Config preview (primer campo)

#### 3. **System**
```
┌─ System Status ──────────────────────────────────────────────────┐
│  ✅ API          Running normally          Just now              │
│  ✅ Scanner      Ready                     Just now              │
│  ✅ Database     Connected                 Just now              │
│  ⚠️  TheHive     Not configured            5 min ago             │
└──────────────────────────────────────────────────────────────────┘

┌─ Maintenance ────────────────────────────────────────────────────┐
│  ⬇️  Export Data                    [Export]                     │
│  ⬆️  Import Data                    [Import]                     │
│  🗑️  Clear All Data (⚠️ Danger)     [Clear]                      │
└──────────────────────────────────────────────────────────────────┘

┌─ Version Information ────────────────────────────────────────────┐
│  Dashboard Version    v2.0.0-cyber                               │
│  API Version          v1.4.2                                     │
│  Scanner Version      v1.2.0                                     │
│  Last Updated         2024-02-26                                 │
└──────────────────────────────────────────────────────────────────┘
```

---

## 🚀 Integración

### Sources Page

Reemplazar `app/sources/page.tsx`:

```tsx
import SourcesPage from "./SOURCES_PAGE_IMPROVED";
export default SourcesPage;
```

**Conectar con API real:**
- Reemplazar `MOCK_SOURCES` con `useSources()` hook
- Conectar `handleTest`, `handleDelete`, `handleAdd` a endpoints reales
- El tipo `Source` debe coincidir con tu API

### Settings Page

Reemplazar `app/settings/page.tsx`:

```tsx
import SettingsPage from "./SETTINGS_PAGE_IMPROVED";
export default SettingsPage;
```

**Conectar con API real:**
- Reemplazar `MOCK_CHANNELS` con `useNotifications()` hook
- Guardar settings en backend con `handleSave`
- Los settings se manejan en estado local (React state)

---

## 📦 Componentes Internos

### Sources
- `SourceCard` - Card individual de fuente
- `AddSourceModal` - Modal de 2 pasos para agregar
- `SourceStats` - Stats cards arriba

### Settings
- `Toggle` - Switch animado
- `StatusIndicator` - Indicador de estado con dot
- `ChannelCard` - Card de canal de notificación
- `SystemStatusCard` - Estado de componente
- `SettingRow` - Fila de setting con icono

---

## 🎨 Estilos Nuevos

### Colores por Tipo de Fuente
| Tipo | Color | Icono |
|------|-------|-------|
| MySQL | 🔵 #3b82f6 | Server |
| S3 | 🟠 #f97316 | Cloud |
| GDrive | 🟢 #22c55e | HardDrive |
| OneDrive | 🔵 #3b82f6 | Cloud |

### Colores por Estado
| Estado | Color | Indicador |
|--------|-------|-----------|
| Connected | 🟢 #22c55e | ● (pulse) |
| Error | 🔴 #ef4444 | ● |
| Configured | 🟡 #eab308 | ● |
| Testing | 🔵 #00f0ff | ● (spin) |

### Colores por Canal
| Canal | Color | Icono |
|-------|-------|-------|
| Slack | 🟣 #a855f7 | MessageSquare |
| Email | 🔵 #3b82f6 | Mail |
| TheHive | 🟠 #f97316 | Shield |
| Webhook | 🟢 #22c55e | Webhook |

---

## 🆚 Comparación con Viejo

### Sources
| Aspecto | Viejo | Nuevo |
|---------|-------|-------|
| Layout | Tabla | Cards grid |
| Info mostrada | Nombre, tipo, estado | + Stats, last scan, alerts, config |
| Acciones | Iconos pequeños | Botones claros |
| Agregar | Form inline | Modal 2 pasos |
| Visual | Simple | Cyber con glow |

### Settings
| Aspecto | Viejo | Nuevo |
|---------|-------|-------|
| Organización | Scroll largo | Tabs |
| Notifications | Lista simple | Cards con test toggle |
| System Status | No mostrado | Grid de componentes |
| Maintenance | No mostrado | Export/Import/Clear |
| Visual | Shadcn default | Cyber con toggles custom |

---

## 🔧 Props y Types

### Source
```tsx
interface Source {
  id: string;
  type: "mysql" | "s3" | "gdrive" | "onedrive";
  name: string;
  config: Record<string, string>;
  status: "connected" | "error" | "configured" | "testing";
  lastChecked?: string;
  alertCount?: number;
  lastScan?: string;
}
```

### NotificationChannel
```tsx
interface NotificationChannel {
  id: string;
  name: string;
  type: "slack" | "email" | "webhook" | "thehive";
  enabled: boolean;
  config: Record<string, string>;
  status: "connected" | "error" | "not_configured";
  lastTest?: string;
}
```

### SystemStatus
```tsx
interface SystemStatus {
  component: string;
  status: "healthy" | "warning" | "error";
  message: string;
  lastCheck: string;
}
```
