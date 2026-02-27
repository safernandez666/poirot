# Scans Page Mejorado - Instrucciones para Claude

## 📁 Archivos Generados

1. `SCANS_PAGE_IMPROVED.tsx` - Página completa de Scans con diseño cyber
2. Este archivo README

## 🎨 Mejoras Incluidas

### 1. Live Scan Panel (Terminal Cyber)
- **Vista tipo terminal** con header y estilo de consola
- **Eventos animados** con colores por tipo:
  - 🔴 CRITICAL / HIGH / MEDIUM / LOW - Con badges de severidad
  - 🟣 Scanning sources - Con spinner animado
  - 🟢 Summary/Done - En verde
  - 🟡 Reopen/New alerts - Tags destacados
- **Auto-scroll** al último evento
- **Scan line effect** (línea de escaneo cyan animada)
- **Timestamp** al hacer hover en cada evento
- **Progress bar** visual durante el scan

### 2. Scan History Table
- **Filas animadas** con entrada suave
- **Badges de estado** con iconos y colores:
  - ✅ Completed (verde)
  - 🔄 Running (cyan animado)
  - ❌ Failed/Error (rojo)
  - ⏱️ Timeout (amber)
- **Highlight** del scan activo
- **Sources** como badges inline
- **Findings** con "+X new" en cyan
- **Duración** en formato legible

### 3. Source Selector Modal
- **Diseño card-based** con selección visual
- **Estados**: Unselected / Selected / All
- **Checkboxes** animados
- **Iconos** por tipo de fuente
- **Backdrop blur** para focus

### 4. Estilo Visual
- **Fondo**: `bg-cyber-grid` con grilla sutil
- **Cards**: Esquinas decorativas, glow cuando hay scan activo
- **Tipografía**: Mix de Inter (UI) y JetBrains Mono (datos técnicos)
- **Colores**: Cyan neón para acentos, gradientes en el scan

## 📸 Vista Previa

```
┌─────────────────────────────────────────────────────────────────┐
│  Security Scans                           [Refresh] [New Scan]   │
├─────────────────────────────────────────────────────────────────┤
│  ┌───────────────────────────────────────────────────────────┐  │
│  │ ⚡ Scan in Progress                              [LIVE]   │  │
│  │                                                           │  │
│  │  ┌─────────────────────────────────────────────────────┐  │  │
│  │  │ 🖥️ scan_output.log          ID: a7f3d2...          │  │  │
│  │  ├─────────────────────────────────────────────────────┤  │  │
│  │  │ ▶️  Initializing scan sequence...                   │  │  │
│  │  │ 🗄️  Scanning MYSQL...        ⏳                   │  │  │
│  │  │ ⚠️  CRITICAL Credit Card @ s3://bucket/file NEW    │  │  │
│  │  │ ⚠️  HIGH API Key @ db://users                    │  │  │
│  │  │ 🗄️  Scanning S3...            ⏳                   │  │  │
│  │  │ ●   Listening for events...                         │  │  │
│  │  └─────────────────────────────────────────────────────┘  │  │
│  │                                                           │  │
│  │  [=================>        ] 60%    2 findings           │  │
│  └───────────────────────────────────────────────────────────┘  │
├─────────────────────────────────────────────────────────────────┤
│  ⏱️ Scan History                                    [12 scans]  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │ STARTED        STATUS      SOURCES    FINDINGS   DURATION │  │
│  │ Feb 26, 10:23  ✅ Completed [MYSQL]   5 (+2)     2m 34s   │  │
│  │ Feb 26, 09:15  ✅ Completed [S3]      12 (+5)    5m 12s   │  │
│  │ Feb 25, 18:30  ❌ Failed    [ALL]     0          30s      │  │
│  │ Feb 25, 14:00  ✅ Completed [MYSQL]   3          1m 45s   │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

## 🔧 Integración

### Paso 1: Copiar el archivo
```bash
# Copiar a la ubicación correcta
cp SCANS_PAGE_IMPROVED.tsx frontend-next/src/app/scans/page.tsx
```

### Paso 2: Asegurar dependencias
El archivo usa estos componentes que deben existir:
- `@/components/sidebar` - Sidebar colapsable
- `@/components/ui/card` - Card con estilo cyber
- `@/components/ui/button` - Button con glow option
- `@/components/ui/badge` - Badge con variants
- `@/components/ui/skeleton` - Loading skeletons
- `@/components/ui/progress-bar` - Progress animado
- `@/components/live-indicator` - Indicador de estado
- `@/hooks/use-api` - Hooks de API (useScanHistory, useScanStatus, etc.)

### Paso 3: Verificar tipos
Asegurarse de que `ScanEvent` y `ScanHistoryEntry` estén definidos en `@/types`

### Paso 4: Estilos CSS Necesarios
```css
/* globals.css */
.bg-cyber-grid {
  background-image: 
    linear-gradient(rgba(0, 240, 255, 0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 240, 255, 0.03) 1px, transparent 1px);
  background-size: 50px 50px;
}

.animate-scan {
  animation: scan 2s linear infinite;
}

@keyframes scan {
  0% { transform: translateY(-100%); }
  100% { transform: translateY(100%); }
}
```

## ⚠️ Cambios Importantes

1. **useScanStream hook**: Se usa para SSE, debe devolver `{ events, connected }`
2. **Button glow prop**: El botón "New Scan" tiene `glow` cuando está escaneando
3. **AnimatePresence**: Para el modal con animaciones de entrada/salida
4. **EventLine**: Componente interno que renderiza cada tipo de evento diferente

## 🧪 Testing

Probar estas funcionalidades:
1. ✅ Abrir modal de nuevo scan
2. ✅ Seleccionar fuentes específicas o "All"
3. ✅ Iniciar scan y ver la terminal en vivo
4. ✅ Ver eventos de findings con severidad
5. ✅ Completar scan y verlo en el historial
6. ✅ Click en un scan del historial para ver sus eventos
7. ✅ Borrar un scan del historial

## 🎨 Personalización

Para ajustar colores o estilos, buscar estas secciones:
- `getSeverityColor()` - Colores de severidad
- `icons` en `EventLine` - Iconos por tipo de evento
- `StatusBadge` configs - Estados del scan
- `Card glow` - Efecto de brillo durante scan

## 📝 Notas

- La terminal tiene **max-h-80** (320px) con scroll
- Los eventos se mantienen en memoria mientras la página está abierta
- El auto-scroll solo funciona cuando el panel está expandido
- El scan line effect solo aparece cuando `isRunning=true`
