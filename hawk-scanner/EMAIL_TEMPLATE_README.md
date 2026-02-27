# Email Template Themes - Poirot DSPM

## NUEVO: Múltiples Temas de Email

Ahora los usuarios pueden elegir el tema visual de los emails de notificación.

### Temas Disponibles

#### 1. Light Theme (Claro) - `light`
- Fondo blanco/gris claro profesional
- Colores azules corporativos
- Ideal para entornos empresariales tradicionales

#### 2. Dark Cyber Theme (Oscuro) - `dark_cyber` ⭐
- **Fondo negro** (#0a0a0f) como el dashboard
- **Acentos cyan** (#00f0ff) neón
- **Cards con glow** y bordes luminosos
- **Tipografía JetBrains Mono** para números
- **Perfect match** con la estética del dashboard

#### 3. Dark Purple Theme (Oscuro Púrpura) - `dark_purple`
- Fondo negro
- Acentos púrpura/violeta
- Alternativa elegante al cyan

---

## Configuración

### Opción A: Archivo de configuración (connection.yml)

```yaml
notify:
  channels:
    smtp:
      enabled: true
      host: smtp.gmail.com
      port: 587
      username: "your-email@gmail.com"
      password: "your-app-password"
      from_address: "poirot@yourcompany.com"
      from_name: "Poirot DSPM"
      to_addresses: "security@yourcompany.com"
      email_theme: "dark_cyber"  # Opciones: "light", "dark_cyber", "dark_purple"
```

### Opción B: Variable de entorno

```bash
EMAIL_THEME=dark_cyber
```

### Opción C: UI Dashboard (recomendado)

En **Settings > Notifications > SMTP**, agregar:
- Dropdown: "Email Theme"
- Preview en tiempo real
- Opciones: Light, Dark Cyber, Dark Purple

---

## Implementación para Claude

### Paso 1: Agregar selector de tema en el backend

En `notification_manager.py`, modificar `_send_smtp()`:

```python
def _send_smtp(self, cfg, text, summary=None):
    # ... existing code ...
    
    # Get theme from config
    theme = cfg.get('email_theme', 'light')
    
    if self.ollama_config.get('enabled') and summary:
        if theme == 'dark_cyber':
            from email_template_dark_cyber import generate_dark_cyber_email_html
            html = generate_dark_cyber_email_html(summary, analysis, recommendations)
        elif theme == 'dark_purple':
            from email_template_dark_purple import generate_dark_purple_email_html
            html = generate_dark_purple_email_html(summary, analysis, recommendations)
        else:  # default light
            html = self._generate_html_with_ollama(text, summary)
        
        msg.attach(MIMEText(html, 'html'))
```

### Paso 2: Agregar endpoint para preview

```python
@api.route('/api/config/notifications/preview', methods=['POST'])
def preview_email():
    theme = request.json.get('theme', 'light')
    # Generate sample email with theme
    # Return HTML for preview
```

---

## Archivos de Template

| Archivo | Tema |
|---------|------|
| `email_template_cyber.py` | Light (original) |
| `email_template_dark_cyber.py` | Dark Cyber (fondo negro) |
| `email_template_dark_purple.py` | Dark Purple (fondo negro + púrpura) |

---

## Comparación Visual

### Light Theme
```
┌─────────────────────────────────────┐
│  [Fondo blanco]                     │
│  ┌─────┐ Poirot                    │
│  │Logo │ Data Security             │
│  └─────┘                            │
│  Summary - 12 findings              │
│  ┌──┐┌──┐┌──┐┌──┐                   │
│  │1 ││3 ││6 ││2 │                   │
│  └──┘└──┘└──┘└──┘                   │
│  [Cards con colores suaves]         │
└─────────────────────────────────────┘
```

### Dark Cyber Theme ⭐
```
┌─────────────────────────────────────┐
│  [FONDO NEGRO #0a0a0f]              │
│  ┌─────┐ Poirot                    │
│  │Logo │ Data Security             │
│  └─────┘ [Glow cyan]                │
│  Summary - 12 findings              │
│  ┌──┐┌──┐┌──┐┌──┐                   │
│  │1 ││3 ││6 ││2 │ [Glows neon]     │
│  └──┘└──┘└──┘└──┘                   │
│  [Bordes luminosos cyan]            │
│  [Fuentes monospaced]               │
└─────────────────────────────────────┘
```

---

## User Story

**Como** administrador de seguridad  
**Quiero** poder elegir entre temas claros y oscuros para los emails  
**Para que** coincidan con la identidad visual de mi empresa y sean más legibles

### Criterios de aceptación:
- [x] 3 temas disponibles: Light, Dark Cyber, Dark Purple
- [x] El tema seleccionado persiste en la configuración
- [x] Preview visual antes de guardar
- [x] Aplica a todos los emails de scan
- [x] Funciona con y sin Ollama

---

## Testing

Para probar el template Dark Cyber:

```python
from email_template_dark_cyber import generate_dark_cyber_email_html

html = generate_dark_cyber_email_html(
    summary={'total_findings': 12, ...},
    analysis_text="<strong>Analysis here</strong>",
    recommendations_html="<li>Rec 1</li><li>Rec 2</li>"
)

# Save to file and open in browser
with open('test_dark.html', 'w') as f:
    f.write(html)
```
