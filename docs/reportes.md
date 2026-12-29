# Historial y reportes Excel · Fase 7

## Uso

Desde Administración, abre **Historial** para consultar y corregir registros, o **Reportes**
para revisar las horas por integrante y exportarlas. Ambos apartados comparten filtros:

- Desde y Hasta: días completos de Lima, ambos incluidos. Se puede dejar un extremo vacío.
- Código: coincidencia parcial, conservando ceros iniciales y guiones bajos.
- Nombre o apellido: coincidencia parcial sin distinguir mayúsculas ni tildes.
- Grado: selección independiente del rol del sistema.
- Estado: todas, en curso o cerradas.

Pulsa **Aplicar filtros**; **Limpiar** vuelve a todo el historial. La paginación conserva los
criterios y vuelve a la primera página cuando se aplican otros. Los resultados anteriores
se ocultan mientras se consulta un criterio nuevo. En Reportes, Exportar permanece
inhabilitado si hay cambios pendientes de aplicar.

Las tablas muestran 25 asistencias o integrantes por página. Los totales corresponden a
todas las coincidencias. El historial mantiene la corrección con motivo y control de versión
implementada en la fase 6. Se incluyen los registros del personal desactivado.

## Periodo y horas

El periodo usa UTC−05:00 (Lima). Por ejemplo, el día 27/12 comienza el 27 a las 05:00 UTC y
termina justo antes del 28 a las 05:00 UTC. Se seleccionan las guardias que se superponen con
ese intervalo, aunque hayan comenzado antes. Una salida exactamente al inicio no se incluye;
un ingreso exactamente al final tampoco. Un registro de duración cero se incluye si su ingreso
cae dentro del periodo.

**Horas en periodo** recorta cada guardia a los límites indicados. **Permanencia completa**
muestra toda su duración, que puede incluir horas fuera del periodo. Las guardias abiertas
se calculan hasta un único corte indicado en pantalla o en el archivo. No se inventa una salida.
Las consultas de lectura usan una transacción y el mismo corte para filas y totales.

Se suman milisegundos antes de dar formato. La pantalla muestra horas y minutos completos;
Excel conserva la precisión numérica, muestra duraciones acumuladas `[h]:mm:ss` y ofrece una
columna de horas decimales con dos decimales visibles. No se reinician las horas al llegar a 24.
Los nombres, códigos y grados son los vigentes al generar el archivo: el esquema actual no
conserva versiones históricas de los datos personales.

## Exportación

**Exportar Excel** abre el selector nativo de Electron. El archivo `.xlsx` incluye:

| Hoja        | Contenido                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------ |
| Resumen     | Una fila por integrante, cantidades, horas en periodo, horas decimales y permanencia completa; total general |
| Asistencias | Todas las guardias coincidentes, ingreso/salida de Lima, estado, duraciones e identificador UUID             |
| Criterios   | Compañía, responsable, corte, filtros y significado de los cálculos                                          |

Se exportan **todas las coincidencias**, no solo la página visible. El corte se toma después
de elegir el destino: puede avanzar respecto de la vista previa, especialmente si hay guardias
abiertas. Se admite un máximo de **50 000 asistencias por archivo** para acotar el consumo de
memoria de ExcelJS. Si se supera, la aplicación exige reducir los criterios; nunca trunca filas.
El límite se comprueba antes y después del selector.

Los encabezados incluyen nombre/número de compañía. Se ajustan anchos, filtros de columnas,
paneles inmovilizados e impresión horizontal. Las fechas representan la hora civil de Lima,
independientemente de la zona del equipo (Excel no almacena una zona horaria en sus fechas).
Los códigos se guardan como texto. Nombres que comienzan con `=` se mantienen como texto,
no se convierten en fórmulas. No se incluyen roles, contraseñas ni hashes.

## Permisos y archivos

Todos los métodos requieren una sesión administrativa de ADMIN activa en `main`. El puente
expone únicamente `getFilterOptions`, `getPreview` y `exportExcel`; no admite rutas del renderer,
SQL, nombres de hojas ni canales arbitrarios. Los handlers verifican ventana, URL, frame y argumentos.

La generación cede el control periódicamente al proceso principal y vuelve a verificar la sesión
tras el selector, durante la creación y antes de confirmar. Cerrar/cambiar la sesión cancela la
operación. Solo se permite una exportación simultánea. La escritura reserva el archivo con `wx`:
**no sobrescribe archivos existentes**. Se escribe y sincroniza el archivo antes de auditar
`EXPORTAR_REPORTE` con responsable, criterios, corte y cantidades. Si falla la escritura, la sesión
o la auditoría, se elimina el archivo nuevo incompleto. Cancelar el selector no crea ni audita
una exportación. Una interrupción abrupta del equipo puede dejar un archivo incompleto que
conviene eliminar manualmente; no se altera SQLite.

## Implementación y pruebas

- `attendanceFilters.js`: validación estricta de criterios y fechas reales de calendario.
- `attendanceReportRepository.js`: una consulta común para historial, resumen y exportación.
- `attendanceWorkbook.js`: creación del libro mediante ExcelJS.
- `reportService.js`: permisos, corte coherente, límite y ciclo de vida del archivo.
- `reportHandlers.js` y preload: comunicación IPC limitada.
- `AttendanceFilters`, `HistoryPanel`, `ReportsPanel` y `ReportSummary`: interfaz reutilizable.

El esquema de fase 7 fue la versión 1; la fase 8 incorpora las revisiones de sincronización en la versión 2. La conexión registra una función de normalización de
texto, sin almacenarla en el esquema ni modificar datos. Las copias siguen siendo SQLite independientes.

Se verificaron 68 pruebas automatizadas, incluidas 13 de filtros/reportes: límites de Lima,
solapamientos, estados, tildes, caracteres literales, paginación, todas las filas del Excel,
lectura del archivo real, valores numéricos en su XML, duraciones mayores a 24 horas, fechas con
zonas del sistema UTC y Asia/Tokyo, cuentas desactivadas, permisos, revocación de sesión,
cancelación, archivos existentes, fallo de auditoría y exceso del límite.

En Electron macOS arm64 se recorrieron filtros combinados, historial de 27 registros en dos
páginas, apertura del corrector, resumen por persona, Excel real con las 27 asistencias,
protección frente a un archivo existente, estado vacío, limpieza, uso sin red, auditoría y cierre
de sesión. Se verificaron anchos de 375, 800 y 1280 píxeles sin desbordamiento de la ventana
ni excepciones del renderer. El selector de destino se simuló exclusivamente en la instancia
de prueba; el archivo se escribió y se volvió a leer realmente. No se ha verificado todavía
su apertura visual en Microsoft Excel ni la ejecución en Windows.

Todos los datos de prueba y archivos generados se usaron en directorios temporales.
No se insertaron registros ficticios en la base real. Google Sheets se implementó en la fase 8, con la prueba contra la hoja real pendiente (ver [sincronizacion.md](sincronizacion.md));
el instalador y las pruebas de Windows, en la fase 9.
