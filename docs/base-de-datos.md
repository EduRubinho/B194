# Base de datos local · Fase 3

SQLite mediante **better-sqlite3** es la fuente principal de datos. Solo el proceso `main`
abre el archivo. No se utilizan servidores ni conexiones a Google para consultar la asistencia.

## Ubicación y ciclo de vida

El archivo se crea en:

```text
app.getPath('userData')/data/asistencia.sqlite
```

En el equipo de desarrollo actual:

```text
/Users/Edu/Library/Application Support/sistema-asistencia/data/asistencia.sqlite
```

En Windows, Electron resuelve la ubicación correspondiente de AppData. La ruta no depende
de la carpeta de instalación, del código fuente ni de `out`. Mantener el nombre de aplicación
y la ruta de datos al preparar las futuras actualizaciones.

La conexión se abre antes de cargar la ventana y se cierra al salir de Electron. Se admite
una sola instancia de la aplicación. Un error al abrir o migrar la base detiene el arranque
con un aviso; no se borra ni se reemplaza automáticamente el archivo.

Se habilitan claves foráneas, WAL y `synchronous = FULL`. La comprobación `quick_check` se
realiza al abrir la conexión. WAL puede producir los archivos auxiliares `-wal` y `-shm`;
no deben eliminarse ni copiarse por separado con la aplicación en uso. Las copias de seguridad
ya se crean mediante la API de backup desde Configuración; ver [administracion.md](administracion.md).
Referencia: [WAL en SQLite](https://sqlite.org/wal.html) y [PRAGMA](https://sqlite.org/pragma.html).

## Esquema inicial, versión 1

| Tabla           | Contenido                                                                                     | Restricciones principales                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `usuarios`      | Código, grado, nombres, apellidos, hash, rol, estado y fechas                                 | ID único de 36 caracteres; código único sin distinguir mayúsculas ASCII; rol `BOMBERO` o `ADMIN`; activo 0/1    |
| `asistencias`   | Usuario, entrada, salida opcional, fecha de sincronización y fechas de creación/actualización | Clave foránea; entrada obligatoria; salida igual o posterior a entrada; una sola asistencia abierta por usuario |
| `auditoria`     | Actor opcional, acción, entidad, identificador, valores anteriores/nuevos y fecha             | Clave foránea de actor y validación de los valores JSON                                                         |
| `configuracion` | Clave, valor y fecha de actualización                                                         | Clave única; se inicializa `zona_horaria = America/Lima`                                                        |

Los servicios de las próximas fases generarán los IDs con `crypto.randomUUID()`.
El grado y el rol tienen columnas independientes. No existe una restricción por día:
se permiten varias asistencias cerradas y guardias que cruzan medianoche.

Las fechas se guardan como enteros de milisegundos UTC. La interfaz las presenta en Lima.
Los contadores usan el intervalo entre la medianoche de Lima y la siguiente, con el fin
excluido. Una salida de una guardia del día anterior cuenta como salida de hoy. El personal
presente incluye todas las asistencias sin salida, aunque su entrada sea anterior a hoy.
Un usuario desactivado con asistencia abierta sigue visible como presente.

`contrasena_hash` tiene una restricción básica del formato bcrypt; no garantiza por sí sola
que un valor sea un hash auténtico. bcryptjs, la generación del hash y la verificación de
credenciales ya se implementaron en la fase 4; ver [autenticacion.md](autenticacion.md).
La migración no inserta cuentas, contraseñas ni asistencias de ejemplo. La cuenta inicial
se crea mediante el asistente. Las credenciales privadas de Google no se guardarán en el repositorio.

## Extensión de sincronización, versión 2

La fase 8 agrega `version_sincronizacion` y `version_sincronizada` a las asistencias.
Una diferencia entre ambas indica un pendiente. Los triggers incrementan la revisión ante
cambios de horarios o datos visibles del personal. Confirmar el envío solo actualiza la
revisión enviada si todavía es la actual; así no se pierde un cambio concurrente.
`sincronizado_en` registra la fecha de confirmación. Los marcadores anteriores se reinician
al migrar, ya que las fases previas no realizaban envíos reales.

Se conservan las cuatro tablas. La configuración incorpora UUID de origen, destino y estado
de Google. La credencial se guarda cifrada por el sistema, no como JSON privado en texto plano.
El protocolo y los límites se detallan en [sincronizacion.md](sincronizacion.md).

## Migraciones

`database/migrations.js` contiene cambios numerados. `PRAGMA user_version` guarda la versión
aplicada, sin agregar una quinta tabla. Cada migración y su avance de versión se ejecutan
en una transacción. Si falla, se revierten sus cambios. Una base con versión posterior a
la soportada se rechaza, conservando sus datos. No editar una migración ya distribuida:
agregar la siguiente versión.

## Lectura desde la pantalla

```text
React → attendanceApi.getDashboardSummary()
      → IPC dashboard:get-summary
      → dashboardRepository → SQLite
```

El preload expone únicamente una función de lectura, sin argumentos. El proceso principal
comprueba la ventana, el frame principal, la URL esperada y la ausencia de argumentos.
El resumen es público según el encargo y solo devuelve los campos visibles de las asistencias
abiertas y los dos contadores; no devuelve hashes, roles, rutas ni consultas SQL.

La lectura de tabla y contadores usa una misma transacción. React consulta al abrir, al
recuperar el foco y cada 15 segundos; el reloj y la permanencia se actualizan cada segundo.
Se muestran estados de carga y error con reintento. Un error no se presenta como cero personas.
El alta inicial y las entradas/salidas ya se validan en `main`. Cada movimiento y su
auditoría comparten una transacción; ver [asistencias.md](asistencias.md). Las operaciones administrativas de la fase 6 también verifican permisos, versiones y reglas
en el proceso principal; ver [administracion.md](administracion.md).

## Módulo nativo y pruebas

better-sqlite3 se mantiene externo al bundle de Vite y sus binarios `.node` se desempaquetarán
del ASAR. `npm run rebuild` ejecuta `electron-builder install-app-deps`; también está incluido
en el `postinstall`. La versión instalada, 13.2, proporciona binarios N-API para macOS y Windows.
Referencias: [dependencias en electron-vite](https://electron-vite.org/guide/dependency-handling)
y [cambio a N-API en better-sqlite3 13](https://github.com/WiseLibs/better-sqlite3/releases/tag/v13.0.0).

```bash
npm run rebuild
npm test
npm run lint
npm run build
npm run dev
```

`src/main/package.json` declara los archivos fuente de esa carpeta como módulos ES,
permitiendo probarlos con Node.js sin transformaciones ni cambiar el formato del código
compilado de Electron. Las diez pruebas de base de datos e IPC, las doce de autenticación
las quince de asistencias y las dieciocho de administración/backup usan carpetas temporales y
no modifican la base real: persistencia, restricciones, medianoche de Lima, datos de auditoría,
rollback de migraciones, rechazo de versiones futuras y autorización/sanitización de IPC.

La base real se comprobó vacía e íntegra dentro de Electron en macOS arm64. También se
verificó la compilación cargada mediante `file://`, su consulta IPC y la recarga con la red
desactivada mediante emulación, manteniendo los datos disponibles. La compilación y las
pruebas en Windows siguen reservadas para la fase 9.
