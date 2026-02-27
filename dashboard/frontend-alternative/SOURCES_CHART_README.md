# Sources Chart Mejorado - Instrucciones

## 📁 Archivo
`SOURCES_CHART_IMPROVED.tsx`

## 🎨 Qué incluye

### 1. **SourceCard** - Tarjeta individual de fuente
```
┌──────────────────────────────────────────────────┐
│  ┌────┐  SOURCE_NAME                    45      │
│  │ 🗄️ │  Last scan: 2h ago             alerts  │
│  └────┘                                          │
│  [==================>        ] 60%               │
│  🔴 critical  ↑ 15%                    View →    │
└──────────────────────────────────────────────────┘
```

**Features:**
- Icono según tipo de fuente (S3=Cloud, MySQL=Server, etc.)
- Contador grande con color según severidad
- Progress bar animada
- Badge de trend (↑↓ con %)
- Badge de severidad (critical/high/medium/low)
- Esquina decorativa con color de severidad
- Glow effect al hover

### 2. **SourceStats** - Resumen arriba
```
┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐
│   5    │ │  127   │ │   2    │ │   25   │
│ Sources│ │ Alerts │ │HighRisk│ │ Avg/Src│
└────────┘ └────────┘ └────────┘ └────────┘
```

### 3. **SourceListItem** - Vista compacta (para dashboard)
```
┌─────────────────────────────────────────────────┐
│ 🗄️  Source Name    [==========>    ]  45 (35%)  │
└─────────────────────────────────────────────────┘
```

### 4. **Vistas disponibles:**
- `SourcesChart` - Grid completo de cards
- `SourcesChartCompact` - Lista compacta (top 5)
- `SourcesByAlertCard` - Card para dashboard principal
- `SourcesPageWrapper` - Wrapper para página completa

## 🚀 Integración

### Opción A: Reemplazar en Dashboard Principal (recomendado)

En `page.tsx` del dashboard, donde estaba:

```tsx
// ANTES (viejo)
<Card>
  <CardHeader>
    <TrendingUp className="h-4 w-4" />
    Alerts by Source
  </CardHeader>
  <CardContent>
    <SourcesBarChart data={...} />
  </CardContent>
</Card>

// DESPUÉS (nuevo)
import { SourcesByAlertCard } from "./SOURCES_CHART_IMPROVED";

<SourcesByAlertCard 
  bySource={data?.by_source} 
  loading={loading} 
/>
```

### Opción B: Página /sources completa

```tsx
// En app/sources/page.tsx
import { SourcesChart } from "./SOURCES_CHART_IMPROVED";

<SourcesChart 
  data={sourcesData} 
  loading={loading}
  onSourceClick={(name) => router.push(`/alerts?source=${name}`)}
/>
```

## 🎨 Colores de Severidad (Automáticos)

| % del máximo | Color | Label |
|-------------|-------|-------|
| > 70% | 🔴 Rojo | critical |
| > 40% | 🟠 Naranja | high |
| > 10% | 🟡 Amarillo | medium |
| ≤ 10% | 🟢 Verde | low |

## 📦 Exports

```tsx
export { 
  SourcesChart,           // Grid completo
  SourcesChartCompact,    // Lista compacta
  SourcesByAlertCard,     // Card para dashboard
  SourcesPageWrapper,     // Wrapper página
  SourceCard,             // Componente individual
  SourceListItem,         // Item de lista
  SourceStats,            // Stats resumen
};
```

## 🧩 Props

```tsx
interface SourceData {
  name: string;           // Nombre de la fuente
  count: number;          // Cantidad de alertas
  severity?: "critical" | "high" | "medium" | "low";  // Opcional
  trend?: number;         // % de cambio (ej: -15 o +23)
  lastScan?: string;      // Texto (ej: "2h ago")
}

interface SourcesChartProps {
  data: SourceData[];
  loading?: boolean;
  onSourceClick?: (source: string) => void;
}
```

## 📸 Comparación

| Aspecto | Viejo (Bar Chart) | Nuevo (Cyber Cards) |
|---------|-------------------|---------------------|
| Visual | Barras horizontales simples | Cards con iconos, glow, progress |
| Info | Solo nombre y número | Nombre, count, trend, severidad, last scan |
| Interacción | Ninguna | Clickable, hover effects |
| Animación | Ninguna | Entrada escalonada, hover scale |
| Estilo | Shadcn neutral | Cyber dark con acentos |
