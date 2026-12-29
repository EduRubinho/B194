# Pantalla principal · Fase 2

## Dirección visual

Una pantalla para la recepción de una compañía de bomberos: lectura inmediata de la
presencia, reloj visible y un acceso rojo de gran tamaño para registrar asistencia.
El contenido se alinea a la izquierda; el reloj ocupa el extremo derecho del encabezado.

Paleta: rojo institucional `#b91c1c`, rojo activo `#991b1b`, blanco `#ffffff`,
fondo `#f3f4f6`, texto `#24272c` y texto secundario `#606975`.
Tipografía local: Segoe UI en Windows y sistema en macOS, sin descargas. Los números
usan cifras tabulares para evitar movimientos al cambiar los segundos.

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Símbolo / Compañía de bomberos              Fecha / Reloj de Lima      │
├──────────────────────────────────────────────────────────────────────┤
│ Control de asistencia                                    Vista previa│
│                                                                      │
│ ┌ Presentes ── Ingresos de hoy ── Salidas de hoy ┐ ┌ Asistencia      ┐ │
│ └───────────────────────────────────────────────┘ │ Acción principal│ │
│ ┌ Personal presente ────────────────────────────┐ └─────────────────┘ │
│ │ Código / Grado / Nombres / Ingreso / Tiempo    │ ┌ Administración  ┐ │
│ │ Tabla o estado vacío                          │ └─────────────────┘ │
│ └───────────────────────────────────────────────┘                     │
├──────────────────────────────────────────────────────────────────────┤
│ Estado de red                       Sincronización: sin configurar    │
└──────────────────────────────────────────────────────────────────────┘
```

## Revisión contra el encargo

El rojo identifica la acción principal y la compañía, sin gradientes ni adornos.
El resumen forma una sola franja, con jerarquía para los presentes. La tabla conserva
el espacio central de trabajo. No se añade un menú lateral porque la pantalla pública
solo tiene dos accesos. En ventanas pequeñas, los accesos pasan encima de la tabla.

## Alcance y estados

- Símbolo provisional de Lucide; reemplazar por el logo oficial cuando sea proporcionado.
- Reloj y fecha en la zona `America/Lima`, actualizados cada segundo.
- Resumen vacío de vista previa: cero registros, sin personas ni asistencias ficticias.
- Columnas previstas: código, grado, nombres, ingreso y permanencia.
- El estado de red refleja `navigator.onLine`; no confirma acceso a internet ni a Google.
- Google Sheets aparece como «Sin configurar»; no se realiza sincronización.
- Los dos accesos abren avisos de disponibilidad. No solicitan ni almacenan credenciales.
- Diálogos nativos con foco inicial, cierre por Escape y devolución del foco al botón.
- Navegación por teclado, foco visible, contraste y desbordamiento horizontal limitado a la tabla.
- SQLite, autenticación y operaciones de asistencia continúan reservados a las fases posteriores.
