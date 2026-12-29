# Entradas, salidas y horas de servicio · Fase 5

El módulo personal permite registrar movimientos y consultar únicamente las horas del
usuario autenticado. Funciona con SQLite y recursos locales, sin necesitar conexión a internet.
BOMBERO y ADMIN utilizan el acceso **Asistencia** para sus propios registros.

## Flujo

1. Desde el inicio público, abrir Asistencia e ingresar código y contraseña.
2. Verificar nombre, código, grado y estado actual.
3. Consultar la permanencia actual, las horas de hoy y el acumulado.
4. Registrar entrada si está fuera de compañía, o salida si tiene una entrada abierta.
5. Ver la confirmación con fecha y hora; en una salida también se muestra la permanencia.
6. Volver automáticamente al inicio tras cuatro segundos, o usar «Volver al inicio».

La sesión se revoca en `main` inmediatamente después de confirmar la transacción. Durante
los cuatro segundos de confirmación ya no hay una sesión autorizada. La pantalla principal
se vuelve a consultar al registrar un movimiento y recupera el foco al cerrar el diálogo.

## Integridad de los registros

El cliente utiliza operaciones explícitas, no un cambio automático entre entrada y salida:

```text
getMySummary()              → Estado y horas del usuario de esta sesión
registerEntry()             → Crear una entrada
registerExit(attendanceId)  → Cerrar la entrada específica mostrada al usuario
```

El usuario y la hora se obtienen en el proceso principal. No se aceptan códigos, usuarios,
fechas, roles ni consultas SQL proporcionados por React para escribir un movimiento.
Todos los canales verifican remitente, frame, URL y cantidad de argumentos.

Cada escritura usa una transacción `IMMEDIATE` y realiza dentro de ella:

- Validación de la sesión, su vigencia y el alcance `attendance`.
- Lectura del estado real del usuario.
- Comprobación del reloj y del movimiento solicitado.
- Inserción o actualización de la asistencia y su auditoría.

Solo después del commit se revoca la sesión. Si falla la escritura o la auditoría, se
revierte la operación y la sesión sigue disponible para reintentar cuando corresponda.
Referencia: [transacciones de SQLite](https://sqlite.org/lang_transaction.html).

El índice único de asistencia abierta sigue siendo una protección adicional. Un doble
clic se bloquea en la interfaz, y un segundo envío posterior al éxito carece de sesión.
Si se autentica otra vez y ya está presente, «Registrar entrada» devuelve un error;
nunca se interpreta ese segundo intento como una salida.

Una salida exige que el identificador coincida con la entrada abierta del usuario. Un ID
ajeno o de una guardia anterior no puede cerrar otro registro. No se crean salidas sin
entrada. Se permiten varios turnos el mismo día y permanencias de más de 24 horas.

Si el reloj está antes del ingreso actual o de la última salida, la operación se rechaza
y se pide revisar la hora del equipo. No se inventa una fecha ni se corrige el reloj del sistema.

## Cálculo de horas

Las fechas se conservan como milisegundos UTC y se presentan en la zona de Lima (UTC−5).
La permanencia es la diferencia entre la salida y la entrada. Mientras una guardia está
abierta se usa la hora actual para la consulta; no se escribe una salida provisional.

- **Total acumulado:** suma de los intervalos del usuario, incluyendo la guardia en curso.
- **Horas de hoy:** suma de las porciones de cada intervalo que caen dentro del día de Lima.
- **Permanencia actual:** tiempo desde la entrada abierta hasta el momento de consulta.

Por ejemplo, una guardia de 22:00 a 06:00 dura ocho horas. A las 06:00, las horas de hoy
son seis y el acumulado incluye las ocho, además de sus otras asistencias.

Los intervalos se suman en milisegundos antes de convertir a horas y minutos. Dos turnos
de treinta segundos suman un minuto, en lugar de perderse al redondear cada turno. Las horas
no se reinician al llegar a 24. La interfaz muestra minutos completos y actualiza la
permanencia cada segundo; los datos exactos siguen guardados en SQLite.

La consulta personal se actualiza cada quince segundos y al recuperar el foco. Al cambiar
el día de Lima se vuelve a consultar para repartir correctamente la guardia nocturna.
La lectura y las escrituras siempre obtienen la identidad desde la sesión de `main`.

## Auditoría y sincronización

Se registran `REGISTRAR_ENTRADA` y `REGISTRAR_SALIDA` en `auditoria`, junto con el actor,
la asistencia, la fecha y los valores anteriores/nuevos. No se registran contraseñas ni hashes.
Las correcciones administrativas y su interfaz ya están disponibles desde la fase 6;
ver [administracion.md](administracion.md).

Una nueva entrada queda sin sincronizar. Al cerrar la asistencia se actualiza `actualizado_en`
y se restablece `sincronizado_en = NULL`, para que la salida pueda sincronizarse en la fase 8.
No se realizan solicitudes a Google en esta fase.

Se conserva el esquema versión 1; no es necesaria una migración adicional.

## Archivos

- `main/repositories/attendanceRepository.js`: consultas personales, escritura y auditoría.
- `main/services/attendanceService.js`: permisos, reglas, transacciones y cierre de sesión.
- `main/ipc/attendanceHandlers.js`: canales específicos con validación de remitente.
- `renderer/src/components/PersonalAttendance.jsx`: estado, horas y botón correspondiente.
- `renderer/src/components/AttendanceReceipt.jsx`: confirmación de un movimiento guardado.
- `renderer/src/components/AuthDialog.jsx`: autenticación, sesión y retorno automático.
- `renderer/src/hooks/usePollingQuery.js`: lectura periódica reutilizada por el inicio y la vista personal.

El cliente pausa las consultas de sesión y estado durante la escritura para que la revocación
esperada no se confunda con un vencimiento antes de mostrar la confirmación. Los botones de
cierre permanecen deshabilitados mientras se recibe la respuesta del registro. Si se pierde
la confirmación, se solicita autenticarse otra vez y comprobar el estado, sin alternar a ciegas
el movimiento ni reenviar una operación con otra identidad.

## Verificación

`npm test` ejecuta **55 pruebas**: 22 de SQLite/autenticación/IPC, 15 de movimientos
y 18 de administración/backup. Cubren persistencia,
revocación de sesión, dobles envíos, sesiones simultáneas, vistas obsoletas, separación de
usuarios, turnos múltiples, medianoche, guardias de más de 24 horas, rollback de auditoría,
reloj atrasado, sesiones vencidas y validación/sanitización de IPC.

También se probó la compilación local en Electron macOS con una base temporal: entrada y
salida desde la interfaz, doble clic, actualización inmediata del resumen, confirmación,
retorno automático con foco, una guardia nocturna, salida ajena rechazada y registro sin red.
Se comprobó la vista en 800 y 375 píxeles sin desbordamiento horizontal. Los datos usados
para estas comprobaciones no se insertaron en la base real del usuario.

El panel administrativo ya está disponible. El historial tiene consulta básica y correcciones;
los filtros avanzados y Excel se completaron en la fase 7; la sincronización se implementó
en la fase 8. Consulta [reportes.md](reportes.md) y [sincronizacion.md](sincronizacion.md).
Las pruebas e instalador de Windows permanecen en la fase 9.
