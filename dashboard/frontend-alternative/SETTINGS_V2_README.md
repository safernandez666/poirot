# Settings Page V2 - Centrada con Tabs

## 📁 Archivo
`SETTINGS_PAGE_V2_CENTERED.tsx`

## 🎨 Cambios principales

### 1. **Layout Centrado**
- Ancho máximo: `max-w-5xl` (1024px)
- Centrado con `mx-auto`
- Padding consistente

### 2. **Navegación por Tabs**
```
┌─────────────────────────────────────────────────────────────┐
│  Settings                                                   │
│  Configure integrations, notifications, and scheduled tasks │
├─────────────────────────────────────────────────────────────┤
│  [Integrations] [Notifications] [Automations]              │
│           ▲ (indicador cyan)                                │
└─────────────────────────────────────────────────────────────┘
```

### 3. **Tres Tabs Claros:**

#### **Integrations**
```
Connected Services                           [+ Add Integration]

┌─────────────────────────────┐ ┌─────────────────────────────┐
│ │ 🛡️  TheHive               │ │ │ 💬  Slack Security        │
│ │     ● Connected           │ │ │     ● Connected           │
│ │                           │ │ │                           │
│ │  url: http://thehive:9000 │ │ │  channel: #security       │
│ │  Last sync: 2 min ago     │ │ │  Last sync: 5 min ago     │
│ │                           │ │ │                           │
│ │  Configure →        [ON]  │ │ │  Configure →        [ON]  │
└─────────────────────────────┘ └─────────────────────────────┘

┌─────────────────────────────┐ ┌─────────────────────────────┐
│ │ 📧  Email Gateway         │ │ │ 🔗  Custom Webhook        │
│ │     ● Error               │ │ │     ● Disconnected        │
│ │                           │ │ │                           │
│ │  smtp: smtp.company.com   │ │ │  Not configured           │
│ │                           │ │ │                           │
│ │  Configure →    [OFF] 🔴  │ │ │  Configure →    [OFF]     │
└─────────────────────────────┘ └─────────────────────────────┘
```

#### **Notifications**
```
Notification Channels                        [+ Add Channel]

┌─────────────────────────────────────────────────────────────┐
│ 💬  Critical Alerts          slack    #security-critical   │
│                              [CRITICAL] [HIGH]        [ON] │
├─────────────────────────────────────────────────────────────┤
│ 📧  Daily Digest             email    security@company.com │
│                              [DAILY_SUMMARY]          [ON] │
├─────────────────────────────────────────────────────────────┤
│ 🔗  Webhook Events           webhook  https://api...       │
│                              [ALL]                   [OFF] │
└─────────────────────────────────────────────────────────────┘

Default Settings
├─ Minimum Severity: [CRITICAL ▼]
└─ Batch Notifications: [ON]
```

#### **Automations**
```
Automated Workflows                          [+ Create Automation]

┌─────────────────────────────────────────────────────────────┐
│ ⚡  Auto-escalate Critical                    [Active]  [ON]│
│                                                            │
│  📡  When: Alert severity = CRITICAL                       │
│  ⚡  Then: Create TheHive case + Notify Slack              │
│                                                            │
│  Last run: 10 min ago  •  Ran 45 times              [Run] │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│ ⚡  Daily Scan Schedule                       [Active]  [ON]│
│                                                            │
│  📡  When: Every day at 02:00                              │
│  ⚡  Then: Run full scan on all sources                    │
│                                                            │
│  Last run: 8 hours ago  •  Ran 128 times            [Run] │
└─────────────────────────────────────────────────────────────┘

┌─ Scheduled Tasks ───────────────────────────────────────────┐
│ ⏰ Configure system-wide scheduled scans and maintenance   │
│                                       [View Schedule]       │
└─────────────────────────────────────────────────────────────┘
```

## 🚀 Integración

### Reemplazar page.tsx existente:
```tsx
import SettingsPageCentered from "./SETTINGS_PAGE_V2_CENTERED";

export default function Page() {
  return <SettingsPageCentered />;
}
```

### O ver en el proyecto alternativo:
Copiar el contenido de `SETTINGS_PAGE_V2_CENTERED.tsx` a:
```
frontend-alternative/src/app/settings/page.tsx
```

## 📦 Props y Conexiones API

### Integrations
```tsx
interface Integration {
  id: string;
  name: string;
  type: "thehive" | "slack" | "email" | "webhook";
  status: "connected" | "error" | "disconnected";
  enabled: boolean;
  lastSync?: string;
  config: Record<string, string>;
}
```
**Conectar con:** `useIntegrations()` hook

### Notifications
```tsx
interface NotificationChannel {
  id: string;
  name: string;
  type: "slack" | "email" | "webhook";
  enabled: boolean;
  recipients: string;
  events: string[];
}
```
**Conectar con:** `useNotifications()` hook

### Automations
```tsx
interface Automation {
  id: string;
  name: string;
  trigger: string;
  action: string;
  enabled: boolean;
  lastRun?: string;
  runCount: number;
}
```
**Conectar con:** `useAutomations()` hook (nuevo)

## 🎨 Features Visuales

1. **Indicador de tab activo**: Línea cyan animada debajo del tab
2. **Barra de estado lateral**: Cada integración tiene una barra de color a la izquierda
3. **Cards con glow**: Al habilitar, el card se ilumina ligeramente
4. **Transiciones suaves**: Entre tabs y al togglear switches
5. **Badges de severidad**: En notificaciones, muestra qué eventos activan
6. **Trigger/Action layout**: En automations, clara separación visual de condición y acción

## 🔧 Diferencias con versión anterior

| Aspecto | Viejo | Nuevo (V2) |
|---------|-------|------------|
| **Layout** | Algunas secciones desalineadas | Centrado, max-width |
| **Navegación** | Tabs arriba, simple | Tabs prominentes con indicador |
| **Integrations** | Lista simple | Grid de cards con barra de estado |
| **Notifications** | Lista simple | Lista con badges de eventos |
| **Automations** | No existía | Nueva sección completa |
| **Header** | Simple | Descriptivo con icono |

## ✅ Checklist para Claude

Al implementar, asegurarse de:
- [ ] Conectar `integrations` con API real
- [ ] Conectar `notifications` con API real  
- [ ] Crear endpoint/API para `automations` (nuevo)
- [ ] Implementar "Add Integration" modal
- [ ] Implementar "Add Channel" modal
- [ ] Implementar "Create Automation" modal
- [ ] Agregar "View Schedule" page/modal
- [ ] Persistir cambios de toggles en backend
