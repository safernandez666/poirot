# Notificaciones Mejoradas - Slack y Teams

## Resumen de Mejoras

Se crearon versiones mejoradas de las notificaciones para Slack y Teams con:
- ✅ Mejor diseño visual
- ✅ Más información útil
- ✅ Botones de acción
- ✅ Gráficos con emojis
- ✅ Mejor organización de datos

---

## Slack Mejorado

### Características Nuevas:

1. **Header dinámico** según severidad
   - 🚨 CRITICAL (rojo)
   - ⚠️ HIGH (naranja)  
   - 🔶 MEDIUM (amarillo)
   - ✅ LOW/COMPLETED (verde)

2. **Stats en 2 columnas**
   ```
   🔴 Critical: `1`    🟠 High: `3`
   🟡 Medium: `6`      🟢 Low: `2`
   ```

3. **Barra de severidad con emojis**
   ```
   🟥🟥🟧🟧🟨🟨🟨🟩
   ```

4. **Sources con íconos**
   - 🗄️ MySQL
   - ☁️ S3
   - 📁 Google Drive

5. **Botones de acción**
   - "🔍 View Full Report" (primary)
   - "⚙️ Settings"

6. **Sección de Análisis AI**
   - Formateado como quote
   - Recomendaciones en lista

---

## Teams Mejorado

### Características Nuevas:

1. **Theme color dinámico**
   - Rojo/Naranja/Amarillo/Verde según severidad

2. **Facts organizados**
   - Severidades primero
   - Separador visual
   - Sources después

3. **Sections colapsables**
   - Análisis AI en sección aparte
   - Recomendaciones en otra

4. **Action buttons**
   - "🔍 View Full Report"
   - "⚙️ Dashboard Settings"

5. **Mejor timestamp**
   - Subtítulo con fecha/hora

---

## Implementación

### En `notification_manager.py`:

```python
# Importar las funciones mejoradas
from notifications_improved import send_slack_improved, send_teams_improved

# Reemplazar en _send_slack():
def _send_slack(self, cfg, text, summary):
    # Get analysis from Ollama if enabled
    slack_analysis = None
    if self.ollama_config.get('enabled'):
        slack_analysis = self._get_ollama_analysis_for_slack(summary)
    
    dashboard_url = os.environ.get('DASHBOARD_URL', 'http://localhost:8080')
    
    send_slack_improved(
        cfg=cfg,
        summary=summary,
        stats={},  # o los stats reales
        new_alerts=[],  # o los alerts reales
        analysis=slack_analysis,
        dashboard_url=dashboard_url
    )

# Reemplazar en _send_teams():
def _send_teams(self, cfg, text, summary):
    teams_analysis = None
    if self.ollama_config.get('enabled'):
        teams_analysis = self._get_ollama_analysis_for_teams(summary)
    
    dashboard_url = os.environ.get('DASHBOARD_URL', 'http://localhost:8080')
    
    send_teams_improved(
        cfg=cfg,
        summary=summary,
        stats={},
        new_alerts=[],
        analysis=teams_analysis,
        dashboard_url=dashboard_url
    )
```

---

## Configuración

Agregar variable de entorno:
```bash
DASHBOARD_URL=http://localhost:8080
```

O en `connection.yml`:
```yaml
notify:
  dashboard_url: "http://localhost:8080"
```

---

## Preview Visual

### Slack:
```
┌─────────────────────────────────────┐
│  🚨 CRITICAL SECURITY ALERT          │
├─────────────────────────────────────┤
│  🔴 Critical: `1`  🟠 High: `3`      │
│  🟡 Medium: `6`    🟢 Low: `2`       │
│                                     │
│  📊 Total Findings: `12`            │
│                                     │
│  🟥🟥🟧🟧🟨🟨🟨🟩🟩🟩🟩🟩🟩      │
├─────────────────────────────────────┤
│  📁 Data Sources:                   │
│  🗄️ MYSQL: `8`    ☁️ S3: `4`        │
├─────────────────────────────────────┤
│  🔍 AI Analysis:                    │
│  > Critical AWS Key exposed...      │
├─────────────────────────────────────┤
│  [🔍 View Full Report] [⚙️ Settings] │
└─────────────────────────────────────┘
```

### Teams:
```
┌─────────────────────────────────────┐
│  🚨 CRITICAL SECURITY ALERT          │
│  Immediate attention required       │
│  ─────────────────────────────────  │
│  🔴 Critical: 1                     │
│  🟠 High: 3                         │
│  🟡 Medium: 6                       │
│  🟢 Low: 2                          │
│  📊 Total: 12                       │
│  ─────────────────────────────────  │
│  📁 MYSQL: 8 findings               │
│  📁 S3: 4 findings                  │
│  ─────────────────────────────────  │
│  🔍 AI Security Analysis            │
│  Critical AWS Key exposed...        │
│  ─────────────────────────────────  │
│  💡 Recommendations                 │
│  1. Rotate credentials              │
│  2. Enable logging                  │
├─────────────────────────────────────┤
│  [🔍 View Full Report]              │
│  [⚙️ Dashboard Settings]            │
└─────────────────────────────────────┘
```

---

## Archivos Entregables

| Archivo | Descripción |
|---------|-------------|
| `notifications_improved.py` | Funciones `send_slack_improved()` y `send_teams_improved()` |
| `NOTIFICATIONS_IMPROVED_README.md` | Esta documentación |

---

## Checklist de Implementación

- [ ] Copiar `notifications_improved.py` a `hawk-scanner/`
- [ ] Importar funciones en `notification_manager.py`
- [ ] Reemplazar llamadas a `_send_slack()` y `_send_teams()`
- [ ] Agregar `DASHBOARD_URL` a variables de entorno
- [ ] Testear envío a Slack
- [ ] Testear envío a Teams
- [ ] Verificar que los botones funcionan
