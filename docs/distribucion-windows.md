# Distribución Windows · Fase 9

El instalador **1.0.0 x64** fue generado y verificado en
[GitHub Actions, ejecución 52688708219](https://github.com/EduRubinho/B194/actions/runs/52688708219)
el 30/12/2026, desde el commit `230f1c1e6b4af3060e188ff8a4985dea772fd7d0`.
Pasaron las 90 pruebas, lint, auditoría, revisión del ASAR, diagnóstico de la aplicación Windows
y la instalación/reinstalación/desinstalación conservando el archivo testigo de datos.
El diagnóstico también comprobó el escudo, los créditos ocultos y la versión del paquete.
La sincronización con Google fue confirmada por el usuario; las pruebas de distribución no
usaron su cuenta de servicio ni escribieron en su hoja.

El artefacto [asistencia-windows-x64-4](https://github.com/EduRubinho/B194/actions/runs/52688708219/artifacts/18215850165)
contiene el `.exe` y su SHA256. Requiere iniciar sesión en GitHub y tiene la retención de 14 días
configurada por el workflow. También se guardan los archivos descargados en `dist/` local.
El SHA256 del instalador descargado se verificó contra el del artefacto:

```text
8ebdf66c4447dd62f4f62af2bfbb790eb7973b09629c0945a846140f77c01561
```

## Destino e identidad

- Windows 10/11 de **64 bits (x64)**. Este entregable no incluye Windows de 32 bits ni ARM64 nativo.
- NSIS, interfaz en español, instalación para el usuario actual y carpeta elegible.
- Nombre comercial: **Control de Asistencia**. Ejecutable: `sistema-asistencia.exe`.
- Identidad estable: `pe.bomberos.asistencia`. El nombre interno sigue siendo `sistema-asistencia`.
- Archivo esperado: `sistema-asistencia-1.0.0-windows-x64-setup.exe`.

`main` fija la ruta de datos en `app.getPath('appData')/sistema-asistencia`, conservando la
ubicación usada desde el desarrollo. En Windows corresponde a `%APPDATA%\sistema-asistencia`;
en macOS, a `~/Library/Application Support/sistema-asistencia`. La base no se guarda dentro de
la carpeta de instalación. Cambiar el nombre comercial o reinstalar no cambia esa ruta.

El usuario final no necesita instalar Node.js, npm ni SQLite por separado.
El instalador no abre automáticamente la aplicación al terminar. La configuración
`deleteAppDataOnUninstall: false` conserva datos al desinstalar. El icono usa el escudo proporcionado de Bomberos del Perú, generado desde
`resources/company-emblem.png` con `npm run icons`.

## Obtener el instalador con GitHub Actions

1. Usa el repositorio conectado [EduRubinho/B194](https://github.com/EduRubinho/B194), rama `main`.
2. Sube el código revisado y `package-lock.json`. No subas la base local, la carpeta `dist`,
   archivos de credenciales ni el JSON de Google. El flujo de Windows no necesita secretos de Google.
3. En el repositorio, abre **Actions → Instalador Windows → Run workflow**. También se ejecuta
   al enviar cambios a `main`, etiquetas `v*` y pull requests dirigidos a `main`.
4. Cuando todas las comprobaciones terminen correctamente, descarga el artefacto
   `asistencia-windows-x64-<número de ejecución>`.
5. Descomprime el artefacto: contiene el `.exe` y su `.sha256`. El flujo no publica una Release,
   no sube el ejecutable a un servidor de actualizaciones y no contiene una URL de ejemplo.

El workflow usa `windows-2022`, Node 24, `npm ci` y versiones de acciones fijadas por SHA.
Tiene permisos de lectura del repositorio; checkout no conserva credenciales en el directorio.
Instala dependencias nativas para Windows (con `node-gyp` 13.2.0, compatible con tar 8), ejecuta pruebas/lint/auditoría, compila y empaqueta
con `--publish never`. Solo conserva el instalador como artefacto después de superar las pruebas.
Los artefactos caducan a los 14 días; guarda una copia aprobada para distribuirla.

Fuentes: [NSIS en electron-builder](https://www.electron.build/nsis/),
[GitHub Actions para Node](https://github.com/actions/setup-node)
y [artefactos de Actions](https://github.com/actions/upload-artifact).

## Comprobaciones automáticas

```bash
npm ci
npm run release:checks
npm run build:win
npm run verify:package -- dist/win-unpacked/resources/app.asar
npm run smoke:installed -- dist/win-unpacked/sistema-asistencia.exe
```

`build:win` debe ejecutarse en Windows para este flujo: el desarrollo continúa en macOS y
la compilación Windows se realiza en GitHub, sin máquinas virtuales locales.

- `verify:source` rechaza claves privadas, credenciales JSON, bases y archivos `.env` en el código.
- `release:checks` ejecuta la revisión de fuente, 90 pruebas, lint, auditoría npm y compilación.
- `verify:package` abre el ASAR y revisa que solo incluya `out`, metadatos y dependencias de
  producción, sin bases ni claves. Verifica que SQLite esté incluido y sus binarios fuera del ASAR.
- `smoke:installed` abre el ejecutable **empaquetado**, con `--diagnostico`, y exige una respuesta
  correcta. Comprueba el asistente, bcrypt, entradas/salidas SQLite, IPC administrativo, reportes,
  ExcelJS, cifrado del sistema, renderer/CSS y aislamiento. El diagnóstico siempre crea un perfil
  temporal nuevo; no admite una ruta de datos suministrada por el usuario, no usa credenciales
  de Google y no inicia la sincronización. El script elimina ese perfil cuando la app termina.
- El script PowerShell de CI instala, prueba, reinstala y desinstala el NSIS. Comprueba por hash
  que un archivo testigo en la carpeta de datos se conserve. Solo puede ejecutarse en runners
  desechables de GitHub y se detiene si ya existe una carpeta de datos de la aplicación.

Las pruebas de CI no sustituyen las pruebas manuales en Windows 10 y 11: `windows-2022` es un
runner Windows Server, no un escritorio de usuario con esas versiones.

## Instalación y actualización en la compañía

Antes de actualizar, crea una copia desde **Administración → Configuración** y guarda también
el instalador anterior. Cierra la aplicación, ejecuta el instalador nuevo y vuelve a abrirla.
Comprueba que no aparezca otra vez el asistente inicial y que continúen los usuarios, guardias,
auditoría y configuración. No borres AppData para solucionar un error de apertura.

En el primer equipo Windows, la configuración inicial crea al administrador. Si se migra una
SQLite de otro equipo, se debe copiar con la app cerrada y mediante una copia íntegra, no copiando
por separado los archivos WAL. La restauración todavía no tiene asistente. La credencial cifrada
con safeStorage puede requerir importar nuevamente el JSON de Google en el nuevo equipo o usuario.
No ejecutes simultáneamente dos copias de la misma base con el mismo UUID de origen.

El instalador inicial queda **sin firma digital de editor**, porque no se proporcionó un
certificado de firma. Windows puede mostrar «Editor desconocido» o SmartScreen. Verifica el
origen y el SHA256; para distribución pública debe prepararse la firma de código con un
certificado de la compañía. No se han desactivado las protecciones de Windows.

Para comprobar la descarga en PowerShell:

```powershell
Get-FileHash .\sistema-asistencia-1.0.0-windows-x64-setup.exe -Algorithm SHA256
```

Compara el resultado con el archivo `.sha256` del mismo artefacto.

## Pruebas manuales pendientes en Windows 10 y 11

Realizar en una base de prueba, sin datos reales de la compañía:

- Instalar como usuario estándar, abrir desde el acceso directo y crear un administrador.
- Crear un bombero, registrar entrada/salida, cerrar y abrir la app y comprobar la persistencia.
- Desconectar la red: registrar otra asistencia, consultar historial y generar un Excel.
- Corregir una guardia con motivo; verificar auditoría, guardias nocturnas y más de 24 horas.
- Importar una cuenta de servicio de prueba, compartir una hoja de prueba y sincronizar.
- Cerrar/reabrir y comprobar que el cifrado permite volver a usar la credencial en ese usuario.
- Probar con escala de pantalla 100/125/150 %, teclado, selectores de archivos y una ruta con espacios.
- Reinstalar y actualizar conservando base/configuración; desinstalar y verificar que los datos continúen.

## Reversión y estado de verificación

Si una versión no puede abrir la base o registra mal un movimiento, deja de usar esa versión,
conserva la base afectada y vuelve al instalador anterior. Si cambió el esquema y el anterior
no lo admite, restaura una copia compatible con la app cerrada. No reduzcas `user_version` a mano.
Si un problema es de Google, pausa la sincronización y continúa registrando localmente.

Verificado en macOS arm64: instalación limpia con `npm ci`, 90 pruebas, lint, compilación, auditoría npm sin avisos, empaquetado
real, revisión del ASAR y diagnóstico del ejecutable empaquetado. Hay una copia de seguridad
previa a la fase 9 dentro de `userData/data/backups`. No se modificaron usuarios ni asistencias
reales para probar el instalador.

Pendiente: firma digital de editor y pruebas manuales en equipos Windows 10/11.
La ejecución aprobada usa Windows Server 2022 en GitHub; no certifica por sí sola todos los
controladores, escalas de pantalla o equipos de la compañía.

## Lista previa a la entrega

- [x] Instalación limpia, pruebas y lint en macOS.
- [x] Auditoría npm sin avisos y fuente sin datos/credenciales.
- [x] Paquete real y módulo nativo SQLite revisados.
- [x] Diagnóstico de la app empaquetada con perfil aislado.
- [x] Copia de seguridad previa y plan de reversión.
- [x] Repositorio conectado y workflow Windows completado.
- [x] NSIS instalado/reinstalado/desinstalado correctamente en CI.
- [ ] Pruebas manuales en Windows 10 y 11.
- [ ] Firma de editor para distribución pública.
