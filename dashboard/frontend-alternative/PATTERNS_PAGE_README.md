# Patterns Page Mejorado - Instrucciones

## 📁 Archivo
`PATTERNS_PAGE_IMPROVED.tsx`

## 🎨 Qué incluye

### 1. **Pattern Cards** - Tarjetas de fingerprint individuales
```
┌─────────────────────────────────────────────────┐
│ │ 🗄️  Pattern Name                🔴 CRITICAL  │
│ │     Category Name                             │
├─┼───────────────────────────────────────────────┤
│ │ ⚠️ 45 alerts          Show regex →            │
│ │                                                 │
│ │ ┌─────────────────────────────────────────┐    │
│ │ │ 📝 Regex                              │    │
│ │ │ ^4[0-9]{12}(?:[0-9]{3})?$             │    │
│ │ └─────────────────────────────────────────┘    │
├─┼───────────────────────────────────────────────┤
│ │ [✏️] [🗑️]                         ID: abc123  │
└─┴───────────────────────────────────────────────┘
  ↑ Barra de severidad en el borde izquierdo
```

**Features:**
- **Barra de color** en el borde izquierdo según severidad
- **Icono de categoría** (PCI, Credentials, PII, etc.)
- **Regex expandible** con animación
- **Badge de severidad** con color
- **Contador de alertas** activas
- **Estado "Default"** para patrones del sistema
- **Acciones**: Edit, Delete (solo custom)
- **Glow effect** al hover según severidad
- **Esquina decorativa** animada

### 2. **Stats Cards**
```
┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐
│   12   │ │   5    │ │   3    │ │  189   │
│Total   │ │Custom  │ │Critical│ │Alerts  │
└────────┘ └────────┘ └────────┘ └────────┘
```

### 3. **Filtros Avanzados**
- Search por nombre
- Filter por severidad (CRITICAL/HIGH/MEDIUM/LOW)
- Filter por categoría
- Clear all filters
- Contador de resultados

### 4. **Agrupación por Categoría**
Los patrones se agrupan visualmente por categoría:
- 🔴 PCI DSS
- 🟠 Credentials  
- 🟡 PII
- 🔵 Infrastructure
- 🟣 Crypto
- ⚪ Other

### 5. **Modal Add/Edit**
```
┌─────────────────────────────────────┐
│  ✏️  Edit Pattern                  │
├─────────────────────────────────────┤
│  Pattern Name                       │
│  [Credit Card - Visa            ]   │
│                                     │
│  Regex Pattern                      │
│  [📝 ^4[0-9]{12}(?:[0-9]{3})?$  ]   │
│                                     │
│  Category: [PCI DSS ▼]              │
│  Severity: [CRITICAL ▼]             │
├─────────────────────────────────────┤
│  [Cancel]        [Save Changes]     │
└─────────────────────────────────────┘
```

## 📸 Vista Completa de la Página

```
┌─────────────────────────────────────────────────────────────────────┐
│  Detection Patterns                           [+ Add Pattern]        │
├─────────────────────────────────────────────────────────────────────┤
│  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐                        │
│  │   12   │ │   5    │ │   3    │ │  189   │   ← Stats              │
│  └────────┘ └────────┘ └────────┘ └────────┘                        │
├─────────────────────────────────────────────────────────────────────┤
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │ 🔍 Search...    [CRIT][HIGH][MED][LOW]  [All Categories ▼]  12 │ │
│  └────────────────────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────────────────────┤
│  🔴 PCI DSS                                    (2)                   │
│  ┌─────────────────┐ ┌─────────────────┐                            │
│  │ Credit Card     │ │ Credit Card     │   ← Cards con              │
│  │ 45 alerts       │ │ 12 alerts       │     barra de color         │
│  │ 🔴 Critical     │ │ 🟠 High         │     en el borde            │
│  └─────────────────┘ └─────────────────┘                            │
├─────────────────────────────────────────────────────────────────────┤
│  🟠 CREDENTIALS                                (3)                   │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐        │
│  │ AWS Access Key  │ │ Private Key     │ │ API Key         │        │
│  │ 12 alerts       │ │ 3 alerts        │ │ 8 alerts        │        │
│  │ 🟠 High         │ │ 🔴 Critical     │ │ 🟠 High         │        │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘        │
└─────────────────────────────────────────────────────────────────────┘
```

## 🚀 Integración

### Como página completa (/patterns)

```tsx
// app/patterns/page.tsx
import PatternsPage from "./PATTERNS_PAGE_IMPROVED";

export default function Page() {
  return <PatternsPage />;
}
```

### Como widget en dashboard (mini versión)

```tsx
import { PatternStats, PatternCard } from "./PATTERNS_PAGE_IMPROVED";

// Solo stats
<PatternStats patterns={patterns} loading={loading} />

// Grid de patterns
<div className="grid grid-cols-3 gap-4">
  {patterns.map((p, i) => (
    <PatternCard
      key={p.id}
      pattern={p}
      index={i}
      onEdit={handleEdit}
      onDelete={handleDelete}
    />
  ))}
</div>
```

## 📦 Exports

```tsx
export default function PatternsPage();     // Página completa
export { PatternStats };                     // Stats cards
export { PatternCard };                      // Card individual
```

## 🔧 Props

```tsx
interface Pattern {
  id: string;
  name: string;
  regex: string;
  category: "PCI" | "CREDENTIALS" | "PII" | "INFRA" | "CRYPTO" | "OTHER";
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  alertCount: number;
  isDefault?: boolean;  // true = no se puede editar/borrar
}
```

## 🎨 Categorías y Colores

| Categoría | Icono | Color | Uso |
|-----------|-------|-------|-----|
| PCI | ⚠️ AlertTriangle | 🔴 Rojo | Datos de tarjetas |
| CREDENTIALS | 🛡️ Shield | 🟠 Naranja | Keys, passwords |
| PII | 👤 Fingerprint | 🟡 Amarillo | Datos personales |
| INFRA | #️⃣ Hash | 🔵 Azul | Configs, IPs |
| CRYPTO | 🏷️ Tag | 🟣 Púrpura | Wallets, keys |
| OTHER | 🏷️ Tag | ⚪ Gris | Otros |

## 🎭 Severidades

| Severidad | Color | Badge |
|-----------|-------|-------|
| CRITICAL | 🔴 #ef4444 | CRITICAL |
| HIGH | 🟠 #f97316 | HIGH |
| MEDIUM | 🟡 #eab308 | MEDIUM |
| LOW | 🟢 #22c55e | LOW |

## 🆚 Comparación con viejo

| Feature | Viejo | Nuevo |
|---------|-------|-------|
| Visual | Tabla simple | Cards cyber |
| Organización | Lista plana | Agrupado por categoría |
| Regex | Siempre visible | Expandible |
| Acciones | Texto | Iconos con hover |
| Filtros | Básico | Search + severity + category |
| Stats | Ninguno | 4 cards animadas |
| Animaciones | Ninguna | Entrada, hover, expand |

## 🔌 Conexión con API

Reemplazar el mock data con tu API:

```tsx
// En lugar de:
const [patterns, setPatterns] = useState<Pattern[]>([...mock data...]);

// Usar:
const { data: patternsData, loading } = usePatterns();
const patterns = patternsData?.patterns || [];
```

Y reemplazar `handleSave`, `handleDelete` con llamadas reales a la API.
