# Control de asistencia · Bomberos del Perú

Aplicación de escritorio desarrollada en JavaScript con Electron, React y electron-vite.
**Estado: instalador Windows x64 generado y verificado en GitHub Actions.**
Las 90 pruebas, el diagnóstico de la app empaquetada y la instalación/reinstalación/desinstalación
pasaron en Windows CI. La sincronización con Google fue confirmada por el usuario.
Quedan la firma digital de editor y las pruebas manuales en equipos Windows 10/11.

## Requisitos

- Node.js 24 LTS (24.15.0 o posterior) y npm. Si usas nvm, ejecuta `nvm use` en esta carpeta.
- macOS para el desarrollo actual. Equipo comprobado: Apple Silicon (arm64).
- Internet para instalar dependencias. La aplicación de esta fase utiliza recursos locales.

## Ejecutar en desarrollo

Desde la carpeta del proyecto:

```bash
npm install
npm run dev
```

Si la base no tiene usuarios, se abre el asistente para crear al primer administrador.
Después se muestra el inicio público con el reloj de Lima, los tres contadores y los accesos
a Asistencia y Administración. No hay credenciales predeterminadas.
Los cambios en React y CSS se actualizan mediante Vite. F12 abre las herramientas de desarrollo.
Para terminar, cierra la aplicación con Cmd+Q y detén el proceso de la terminal con Ctrl+C.

## Verificar y compilar

```bash
npm test
npm run lint
npm run build
npm start
```

`build` genera `out/main`, `out/preload` y `out/renderer`. `npm start` abre esa compilación local;
no genera un instalador. No edites `out/` ni `node_modules/`.

## Organización

```text
src/
  main/
    index.js                    Ventana, seguridad y ciclo de vida de SQLite
    database/                   Conexión y migraciones versionadas
    repositories/               Consultas de asistencia y usuarios
    services/                   Autenticación, asistencia, administración, backup y reportes
    ipc/                        Canales públicos, de autenticación y de asistencia
  preload/index.js              Puente limitado mediante contextBridge
  renderer/
    index.html                  Documento HTML en español y política CSP
    src/
      main.jsx                  Punto de entrada de React
      App.jsx                   Configuración inicial o inicio público
      pages/HomePage.jsx        Composición de la pantalla pública
      pages/SetupPage.jsx       Asistente del primer administrador
      pages/AdminPage.jsx       Sesión y navegación administrativa
      components/               Encabezado, resumen, tabla, estado y diálogos
      components/admin/         Personal, historial, reportes, auditoría y configuración
      hooks/                    Reloj y estado de red
      utils/dateTime.js         Formato de fecha, hora y permanencia
      assets/main.css           Tailwind, paleta y estilos adaptables
 electron.vite.config.mjs       Configuración de los tres procesos y Tailwind
 electron-builder.yml           Base de empaquetado, pendiente de validar en fase 9
 .nvmrc                        Versión de Node.js recomendada
```

Tailwind CSS se integra mediante `@tailwindcss/vite` y `@import 'tailwindcss'`.
El color `institutional` se define en `main.css`; no se necesita `tailwind.config.js`
para esta configuración. Referencia: [instalación oficial con Vite](https://tailwindcss.com/docs/installation/using-vite).

`main` tiene acceso a Electron, SQLite y al sistema operativo. `preload` expone información
sobre versiones y métodos concretos para el resumen, la autenticación y la asistencia.
`renderer` utiliza React y no tiene acceso a
Node.js ni a IPC genérico. Están activados `contextIsolation` y `sandbox`, y desactivado
`nodeIntegration`, siguiendo las [recomendaciones de seguridad de Electron](https://www.electronjs.org/docs/latest/tutorial/security).

El canal de lectura valida la ventana, el frame, la URL y la ausencia de argumentos.
Los canales de autenticación validan además los datos y los permisos en `main`. SQLite se guarda en
`app.getPath('userData')/data/asistencia.sqlite`; se crean las tablas `usuarios`, `asistencias`,
`auditoria` y `configuracion`, sin usuarios ni asistencias de ejemplo.
El esquema, las migraciones y las pruebas están descritos en [docs/base-de-datos.md](docs/base-de-datos.md).

## Pantalla principal

- **Reloj:** fecha y hora de `America/Lima`, actualizadas cada segundo.
- **Resumen:** bomberos presentes, ingresos y salidas del día. Los contadores de esta
  pantalla provienen de SQLite, con actualización automática cada 15 segundos y al recuperar
  el foco. También se actualizan inmediatamente tras guardar una entrada o salida.
  Una base nueva parte de cero, sin registros ficticios.
- **Personal presente:** tabla preparada para código, grado, nombres, hora de ingreso y
  permanencia. Los registros abiertos permanecen visibles aunque el ingreso sea de otro día.
- **Asistencia y Administración:** solicitan código y contraseña y muestran el perfil
  autenticado. ADMIN puede acceder a ambos; BOMBERO solo a Asistencia. Las sesiones vencen
  y pueden cerrarse explícitamente. Asistencia muestra el estado personal, las horas de hoy
  y el acumulado, y permite registrar el movimiento que corresponda. Tras guardarlo, revoca
  la sesión y vuelve automáticamente al inicio. Administración abre un panel propio con
  gestión de usuarios, historial editable con motivo, auditoría, configuración y copias.
- **Red:** cambia con la conectividad que reporta el equipo; «Red disponible» no certifica
  acceso a internet o a Google Sheets. El pie consulta el estado de sincronización, los pendientes
  y la última confirmación sin exponer el destino ni la credencial.
- **Identidad:** el nombre y número se editan desde Configuración y se muestran en el
  encabezado. El símbolo de llama es provisional; el logo oficial puede sustituirse en
  `components/CompanyHeader.jsx` cuando se proporcione.
- **Accesibilidad:** foco visible, enlace para saltar al contenido, diálogos nativos y
  desplazamiento horizontal de la tabla cuando no cabe en la ventana.

La composición está en `pages/HomePage.jsx` y las consultas se coordinan en
`hooks/useDashboardSummary.js`. La pantalla distingue entre carga, error y resultado vacío,
con un botón para reintentar la consulta. La dirección visual y el alcance están en
[docs/interfaz-fase-2.md](docs/interfaz-fase-2.md). Los iconos se incluyen en el paquete mediante
[Lucide React](https://lucide.dev/guide/react/getting-started), sin depender de una CDN.

El asistente, los permisos y las pruebas están documentados en
[docs/autenticacion.md](docs/autenticacion.md). La creación de cuentas para las pruebas de
interfaz se realizó en una base temporal, sin crear usuarios en la base real. El flujo de
asistencia y sus comprobaciones se detallan en [docs/asistencias.md](docs/asistencias.md).
El panel, sus permisos, correcciones y copias se describen en
[docs/administracion.md](docs/administracion.md). Los ensayos del panel también utilizaron
una base temporal, incluyendo el archivo de copia de seguridad.
Los criterios de fechas, cálculo de horas y exportación están en [docs/reportes.md](docs/reportes.md).
La configuración de Google y los límites de sincronización están en
[docs/sincronizacion.md](docs/sincronizacion.md).
En Administración → Reportes, aplica los filtros y pulsa Exportar Excel; se incluyen todas las
coincidencias (hasta 50 000 asistencias), aunque solo se muestre una página.

## Desarrollo progresivo

1. **Inicialización (completa):** Electron, React, electron-vite y Tailwind CSS.
2. **Pantalla principal (completa):** diseño institucional, Lucide React, reloj y estructura visual.
3. **SQLite (completa):** better-sqlite3, tablas, migraciones, repositorio y resumen real.
4. **Usuarios (completa):** bcryptjs, primer administrador, autenticación, sesiones y roles.
5. **Asistencia (completa):** entradas, salidas, permanencia, horas propias y cierre automático.
6. **Administración (completa):** personal, correcciones auditadas, configuración y backups.
7. **Historial y reportes (completa):** filtros compartidos, horas por periodo y exportación con ExcelJS.
8. **Sincronización (implementada):** cola, UUID, credencial cifrada y Google Sheets API; el usuario confirmó el envío.
9. **Distribución (verificada en CI):** instalador NSIS x64 generado, aplicación empaquetada e instalación/reinstalación/desinstalación comprobadas en Windows. Pendientes firma y pruebas manuales en Windows 10/11.

Las dependencias y el lockfile incluyen las herramientas de las nueve fases. El desarrollo
continúa en macOS; el instalador Windows se compila en GitHub Actions, sin máquinas virtuales
locales. Las instrucciones y limitaciones están en [docs/distribucion-windows.md](docs/distribucion-windows.md).

El proyecto está conectado a [EduRubinho/B194](https://github.com/EduRubinho/B194), rama `main`.
No subas contraseñas, credenciales de Google, bases de datos ni archivos `.env` al repositorio.
`electron-builder` solo empaqueta `out`, `package.json` y dependencias de producción.

## Comprobación en este equipo

Se verificaron 90 pruebas de base de datos, autenticación, asistencia, administración, reportes, sincronización e IPC (`npm test`), `npm run rebuild`,
`npm run lint`, `npm run build` y el arranque de Electron en macOS arm64.
La ventana renderizó React, Tailwind y los iconos locales de Lucide. El puente del preload sigue
disponible con aislamiento de contexto; `require`, `process` e IPC genérico no están expuestos al renderer.
Se comprobaron el reloj de Lima, ambos accesos, cierre de diálogos con Escape y devolución
del foco, entradas/salidas, confirmación, retorno automático, estado sin red y ausencia de desbordamiento en anchos de 375, 800, 1280 y 1920 píxeles.

Si ejecutas desde una herramienta que define `ELECTRON_RUN_AS_NODE=1` y aparece un error
sobre `electron.app` o `isPackaged`, inicia el desarrollo en macOS con:

```bash
env -u ELECTRON_RUN_AS_NODE npm run dev
```

Esa variable hace que Electron funcione como Node.js y no como aplicación de escritorio.
En una terminal normal basta con `npm run dev`.

La auditoría npm de la fase 9 informó **0 vulnerabilidades** tras actualizar las dependencias
transitivas de empaquetado mediante overrides acotados: `semver` 7.8.6, `minimatch` 11.0.31
y `tar` 8.2.3, junto con `node-gyp` 13.2.0 compatible con esa versión de tar. Se comprobó el empaquetado y el arranque con esas versiones. No se aplicó
`npm audit fix --force`.

ExcelJS mantiene `unzipper` 0.12.5 y `uuid` 11.1.1. Los iconos se generan desde `build/icon.svg`
con `npm run icons`. Para ejecutar la revisión previa de distribución:

```bash
npm run release:checks
npm run build:mac
npm run verify:package
npm run smoke:installed -- "dist/mac-arm64/Control de Asistencia.app/Contents/MacOS/Control de Asistencia"
```

La app empaquetada se verificó en macOS y Windows CI. Descarga el instalador y su SHA256 desde
[la ejecución aprobada de GitHub Actions](https://github.com/EduRubinho/B194/actions/runs/52577600290)
o utiliza el archivo guardado en `dist/sistema-asistencia-1.0.0-windows-x64-setup.exe`.
La firma de editor y las pruebas manuales en equipos Windows 10/11 siguen pendientes;
consulta la guía de distribución.
