# Email Template Themes - Opciones de Diseño

## Opción 1: Light Theme (Actual)
Fondo claro profesional, similar al email que ya te gustó.

## Opción 2: Dark Cyber Theme (NUEVO - Fondo Negro) ⭐
Tema oscuro con fondo negro y acentos cyan, igual que el dashboard.

## Opción 3: Dark Purple Theme
Tema oscuro con acentos púrpura/neón.

---

## Implementación

Agregar configuración en `connection.yml`:

```yaml
notify:
  channels:
    smtp:
      enabled: true
      host: smtp.gmail.com
      port: 587
      # ... otras configs
      email_theme: "dark_cyber"  # Opciones: "light", "dark_cyber", "dark_purple"
```

O desde el dashboard UI, en Settings > Notifications:
- Theme selector dropdown
- Preview del email en tiempo real

---

## User Story

Como usuario de Poirot DSPM,
Quiero poder elegir el tema de los emails de notificación,
Para que coincidan con la estética de mi empresa o mi preferencia personal.

### Criterios de aceptación:
1. Tres temas disponibles: Light, Dark Cyber, Dark Purple
2. El tema seleccionado se aplica a todos los emails de scan
3. Preview visual en la configuración
4. Persiste en la configuración (connection.yml)
