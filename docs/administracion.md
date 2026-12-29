# Panel administrativo · Fase 6

El acceso Administración exige una cuenta activa con rol `ADMIN` y una sesión abierta desde
ese acceso. El grado no concede permisos. Al autenticarse, el diálogo transfiere la sesión
al panel completo sin cerrar la sesión durante el cambio de vista. La ventana sigue aislada
de Node.js y usa métodos IPC concretos; cada operación verifica remitente y autorización en `main`.

## Apartados

| Apartado       | Funciones disponibles                                                                 |
| -------------- | ------------------------------------------------------------------------------------- |
| Dashboard      | Personal activo, presentes, movimientos del día y actividad reciente                  |
| Personal       | Buscar por código/nombre, crear, editar, activar/desactivar y restablecer contraseñas |
| Historial      | Consultar con filtros avanzados y paginación; corregir fechas con motivo              |
| Auditoría      | Consultar responsables, acciones y valores anteriores/nuevos con paginación           |
| Configuración  | Nombre y número de compañía, última copia y creación de copias SQLite                 |
| Reportes       | Resumen por integrante y exportación Excel; completado en fase 7                      |
| Sincronización | Destino Google, credencial cifrada, pendientes, envío manual, automática y pausa      |
| Cerrar sesión  | Revoca la sesión y regresa al inicio público                                          |

Los listados se sirven en páginas de 25 registros. La búsqueda usa parámetros SQL y trata
`%` y `_` como texto literal. Las fechas de la interfaz y de las correcciones corresponden
a Lima, Perú (UTC−5), aunque el sistema operativo tenga configurada otra zona horaria.

## Gestión del personal

Crear una cuenta solicita nombres, apellidos, código, grado, rol, estado y contraseña con
confirmación. El código es único sin distinguir mayúsculas ASCII. Las contraseñas se validan
y se procesan con bcryptjs de forma asíncrona, con coste 12 en la aplicación real.
Los perfiles de usuarios y la auditoría nunca devuelven contraseñas ni hashes al renderer.

Editar conserva el UUID y el historial del usuario. La baja es una desactivación, no un
borrado. Las reglas se verifican dentro de una transacción:

- Debe quedar al menos un administrador activo; no se puede desactivar ni degradar al último.
- Una cuenta con una entrada abierta debe registrar o corregir su salida antes de desactivarse.
- Editar o restablecer la contraseña revoca todas las sesiones del usuario afectado.
- Si el administrador modifica su propia cuenta, la operación se confirma y se vuelve al
  inicio para autenticarse nuevamente con los datos actualizados.

Los formularios llevan la versión `actualizado_en` que leyeron. Si otro cambio la modifica,
se rechaza el formulario obsoleto y se pide abrirlo de nuevo. La versión aumenta al menos un
milisegundo por edición, incluso si varias ocurren en el mismo instante del reloj.

Las operaciones asíncronas vuelven a verificar la sesión y su generación después de bcrypt.
Cerrar sesión, recargar o cambiar de cuenta mientras se calcula el hash cancela la escritura
pendiente. Un restablecimiento también vuelve a comprobar la versión del usuario antes de guardar.

## Correcciones de asistencia

Se puede modificar el ingreso y la salida de una asistencia existente, o dejarla abierta
sin salida. Se exige un motivo de 5 a 300 caracteres. No se puede cambiar su usuario ni su UUID.
Los segundos se muestran en el formulario; si una fecha no se cambia, se preservan sus
milisegundos originales.

Se rechazan fechas futuras, salidas anteriores al ingreso y superposiciones con otra
asistencia del mismo usuario. Los intervalos adyacentes son válidos. Una cuenta desactivada
no puede quedar con una asistencia abierta. Las verificaciones y la escritura ocurren bajo
una transacción `IMMEDIATE`, junto con el registro `CORREGIR_ASISTENCIA` de auditoría.
Se guardan actor, motivo, valores anteriores, nuevos y fecha. Si la auditoría falla, se
revierte también la corrección. El registro vuelve a quedar pendiente de sincronización.

## Configuración pública

El nombre y número de compañía se guardan en `configuracion` con control de versión. El
encabezado los muestra tanto en Administración como en el inicio público. El resumen público
solo devuelve estas dos claves; los metadatos de copias de seguridad permanecen protegidos.
La zona horaria sigue fija en `America/Lima`. El símbolo de llama continúa siendo provisional
hasta recibir un logo oficial; no se ha descargado ni inventado un emblema de compañía.

## Copias de seguridad

«Crear copia de seguridad» abre `dialog.showSaveDialog` en el proceso principal. El renderer
no proporciona una ruta de destino. La aplicación exige un nombre nuevo y reserva el archivo
con creación exclusiva: no sobrescribe archivos existentes, incluida la base activa.
Los cambios de compañía pendientes deben guardarse antes de crear la copia.

La copia utiliza `database.backup()`, la API de backup de SQLite, e incluye los datos del WAL.
Se obtiene una base SQLite independiente con usuarios, hashes de contraseña, asistencias,
auditoría y configuración. Debe guardarse en una ubicación de confianza.
Referencia: [API de backup de better-sqlite3](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md)
y [selector nativo de Electron](https://www.electronjs.org/docs/latest/api/dialog).

La sesión se vuelve a validar después de elegir el archivo, durante la copia y antes de
registrar su finalización. Si se revoca o falla la operación, se elimina únicamente el archivo
nuevo creado para esa copia incompleta. Cancelar el selector no crea una copia. Al terminar
se guardan la fecha y el nombre del archivo y se registra `CREAR_COPIA_SEGURIDAD` en la auditoría.
La copia se genera antes de registrar su propio evento de creación en la base original.

Esta fase crea copias; no incluye un asistente de restauración ni reemplaza la base activa.

## Implementación

- `main/repositories/adminRepository.js`: consultas paginadas, usuarios, correcciones, configuración y auditoría.
- `main/services/adminService.js`: autorización, reglas y transacciones administrativas.
- `main/services/adminValidation.js`: validación de formularios y filtros.
- `main/services/backupService.js`: copia coherente, reserva del archivo y cancelación.
- `main/ipc/adminHandlers.js`: canales concretos, argumentos y errores sanitizados.
- `renderer/src/pages/AdminPage.jsx`: sesión y navegación administrativa.
- `renderer/src/components/admin/`: pantallas, formularios, tablas y acciones reutilizables.

No se agregaron dependencias ni tablas nuevas. Se conserva el esquema de versión 1 y los
registros existentes. La base continúa en `userData/data/asistencia.sqlite`.

## Verificación

Al completar la fase 6 se verificaron **55 pruebas**, de las cuales 18 corresponden a Administración y backup.
Incluyen permisos de todas las operaciones, contraseñas, revocación de sesiones, último ADMIN,
cuentas con guardias abiertas, formularios obsoletos, concurrencia durante bcrypt, correcciones,
solapamientos, auditoría, configuración pública, paginación y copias íntegras sin sobrescritura.

En Electron macOS se probó el recorrido completo con datos temporales: login y transferencia
al panel, alta/edición/desactivación, restablecimiento de contraseña, corrección con motivo,
auditoría, configuración, backup, cierre de sesión y rechazo de BOMBERO. El selector de archivo
se simuló exclusivamente en la instancia de prueba; la copia se creó realmente y se abrió
con SQLite para verificar su integridad. El código de la aplicación usa el selector nativo.
También se comprobó Administración sin red y la distribución en 800 y 375 píxeles sin
desbordamiento horizontal de la ventana. Las tablas conservan su desplazamiento propio.

Las pruebas no crearon usuarios, asistencias ni configuración de ejemplo en la base real.
Excel y los filtros avanzados se completaron en la fase 7: consulta [reportes.md](reportes.md).
Google Sheets está implementado en la fase 8: consulta [sincronizacion.md](sincronizacion.md).
Falta verificar la hoja de la compañía con su credencial real. Windows y su instalador siguen
pendientes de la fase 9.
