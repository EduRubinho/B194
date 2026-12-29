# Historial y reportes · Fase 7

Se mantiene la paleta institucional, Segoe UI/sistema y la navegación de Administración.
El historial incorpora una franja de filtros por periodo, código, nombre, grado y estado.
Los filtros se aplican con un botón explícito y se pueden limpiar; la paginación conserva
los criterios aplicados. Las fechas son días de Lima y consideran guardias que cruzan el periodo.

Reportes utiliza el mismo formulario. Muestra el corte de cálculo, los totales y un resumen
por persona antes de exportar. La acción roja «Exportar Excel» genera un archivo con todos
los registros coincidentes, no solo la página visible. El selector de archivo es nativo.

```text
Reportes / Exportar Excel
┌ Desde / Hasta / Código / Nombre / Grado / Estado ┐
│ Aplicar filtros                  Limpiar         │
└──────────────────────────────────────────────────┘
Totales: asistencias / horas en periodo / en curso
Tabla: código / grado / nombre / asistencias / horas
Paginación
```

El Excel conserva rojo, blanco y gris en encabezados discretos. Incluye «Resumen»,
«Asistencias» y «Criterios», con columnas ajustadas, filtros y encabezados inmovilizados.
Las fechas se presentan en hora de Lima y las duraciones usan formato acumulado de horas
para conservar guardias de más de 24 horas. Los registros en curso identifican su corte.

Revisión contra el encargo: no se añaden gráficos decorativos, no se inventan registros y
no se interpreta el grado como rol. Los cálculos del periodo recortan cada guardia a sus
límites; la permanencia completa queda identificada aparte. La exportación no modifica
las asistencias y no incorpora contraseñas ni hashes. Google Sheets sigue en la fase 8.
