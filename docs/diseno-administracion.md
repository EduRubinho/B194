# Panel administrativo · Fase 6

Se conserva la identidad institucional: rojo `#b91c1c`, rojo activo `#991b1b`, blanco
`#ffffff`, fondo `#f3f4f6`, texto `#24272c` y secundario `#606975`; tipografía local
Segoe UI/sistema, números tabulares y contenido alineado a la izquierda.

Tras autenticar ADMIN, el espacio de trabajo ocupa la ventana. Una columna lateral
agrupa Dashboard, Personal, Historial, Reportes, Auditoría y Configuración. El cierre
de sesión permanece visible. En ventanas estrechas la navegación pasa a una franja
superior, y solo las tablas se desplazan horizontalmente.

```text
Encabezado institucional / Fecha y reloj de Lima
┌ Navegación ────┬ Área de trabajo ─────────────────────┐
│ Identidad      │ Título / acción principal           │
│ Dashboard      │ Búsqueda / tabla / paginación        │
│ Personal       │                                      │
│ Historial      │ Formularios en diálogos nativos      │
│ Reportes       │ con estados de guardado y errores    │
│ Auditoría      │                                      │
│ Configuración  │                                      │
│ Cerrar sesión  │                                      │
└────────────────┴──────────────────────────────────────┘
```

La revisión contra el encargo mantiene un solo acento rojo por acción principal, sin
adornos ni estadísticas inventadas. Los formularios distinguen rol y grado, informan
el estado del usuario y piden motivo al corregir una asistencia. Las acciones usan
etiquetas explícitas, foco visible y confirmaciones de resultado.

Historial permite consultar registros y corregirlos con auditoría. Los filtros por
periodo y grado, y la exportación Excel, se completarán en la fase 7. Reportes muestra
su disponibilidad pendiente sin simular archivos exportados. Configuración permite
identificar la compañía y crear una copia de seguridad mediante el selector nativo.
