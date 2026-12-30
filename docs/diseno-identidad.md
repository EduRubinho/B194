# Identidad y créditos del sistema

Paleta existente: institucional #b91c1c, activo #991b1b, blanco #ffffff, tinta #24272c,
texto secundario #606975 y borde #e2e5e9. Se conserva la tipografía del sistema y la
composición del inicio, asistencia y Administración.

El escudo proporcionado por el usuario es la fuente única de la identidad. Se conserva
íntegro, con sus proporciones y transparencia originales, en `resources/company-emblem.png`. El
encabezado mantiene su espacio actual de 52 × 56 px. Los formatos PNG, ICO e ICNS y el
SVG contenedor se generan desde esta imagen para ventana, aplicación e instalador.

El botón Info de Lucide mide 16 px dentro de un área de interacción de 32 px. Se fija
en la esquina inferior derecha. El pie reserva un pequeño espacio lateral para que no
se superponga a la última confirmación de sincronización. El popover aparece hacia arriba,
centrado, blanco, con borde, radio de 12 px y sombra tenue. Solo sus títulos usan negrita.

```text
Contenido actual de la pantalla
Estado de conexión / sincronización                         (i)
                                             ┌───────────────┐
                                             │ Acerca del    │
                                             │ sistema       │
                                             └───────────────┘
```

Revisión: no se añaden paneles ni se reorganizan las acciones existentes. Los créditos
permanecen ocultos hasta pulsar el botón, con cierre por fuera y Escape. La transición
es de 140 ms y se desactiva si el sistema solicita movimiento reducido. La versión proviene
del `package.json` mediante el preload; no se duplica una versión escrita en el componente.
