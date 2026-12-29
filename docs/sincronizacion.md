# Google Sheets · Fase 8

La integración está implementada. SQLite conserva la asistencia y la sincronización envía
una copia a Google Sheets. Registrar entradas, salidas, correcciones, consultar horas y
exportar Excel siguen funcionando sin internet. No hay servidores propios ni Express.

## Configurar la compañía

1. En [Google Cloud Console](https://console.cloud.google.com/), selecciona o crea un proyecto
   y habilita **Google Sheets API**.
2. Crea una **cuenta de servicio** desde IAM y administración. Para acceder a esta hoja no
   hace falta concederle un rol global de Editor del proyecto ni delegación de dominio.
3. En las claves de esa cuenta, crea una clave JSON y guárdala fuera del proyecto y del
   instalador. Algunas organizaciones no permiten crear claves: en ese caso su administrador
   deberá habilitar una alternativa antes de usar esta integración.
4. En la aplicación, entra como ADMIN y abre **Sincronización**. Guarda el enlace o el
   identificador de la hoja de la compañía.
5. Pulsa **Importar credencial JSON**. El selector de archivos es nativo y la aplicación
   muestra únicamente el correo de la cuenta, nunca su clave.
6. Comparte la hoja con ese correo, con permiso **Editor**. No basta con compartirla con
   el usuario que utiliza Google en el navegador. No es necesario hacerla pública.
7. Pulsa **Sincronizar ahora** para un envío manual. Marca **Activar sincronización automática**
   y guarda si quieres que se envíen pendientes mientras la aplicación esté abierta.

Importar o cambiar una credencial deja la automática en pausa. Guardar un destino sin
activarla no envía registros. El envío manual sí requiere configuración y permiso ADMIN,
aunque la automática esté pausada. El enlace recibido en esta conversación se guarda como
destino local, desactivado y sin inventar credenciales.

Documentación: [cuentas de servicio de Google](https://developers.google.com/identity/protocols/oauth2/service-account),
[crear claves de cuentas de servicio](https://cloud.google.com/iam/docs/creating-managing-service-account-keys)
y [permisos de Google Sheets](https://developers.google.com/workspace/sheets/api/scopes).

## Datos y destino

Cada base tiene un UUID de origen persistente. La integración crea una pestaña
`Asistencias_<UUID de origen>` en la hoja indicada; las demás pestañas se conservan.
Las dos primeras filas contienen el identificador de origen y los encabezados. Se comprueban
antes de escribir. No las renombres ni edites durante la sincronización. Puedes usar otras
pestañas para informes, consultas y fórmulas que lean esta pestaña.

Se envían UUID de asistencia e integrante, código, grado, nombre completo, ingreso/salida
civil de Lima, estado, permanencia de guardias cerradas, fecha de actualización UTC, revisión
y origen. Una asistencia abierta tiene salida y permanencia vacías; su duración actual se
consulta en la aplicación. Los códigos y nombres se envían con `valueInputOption: RAW`:
conservan ceros iniciales y los nombres que comienzan con `=` se guardan como texto.
No se envían contraseñas, hashes, roles, auditoría ni la base SQLite completa.

La sincronización es **unidireccional**. Google Sheets no reemplaza los datos locales.
Los cambios que alguien haga en la pestaña pueden ser sobrescritos al reenviar el registro.
La app conserva filas remotas que ya no están en una copia antigua de SQLite: no borra
filas de Google ni importa asistencias desde ellas.

## Cola y reintentos

La migración SQLite versión 2 agrega `version_sincronizacion` y `version_sincronizada` a
`asistencias`. Los triggers incrementan la primera cuando cambia una entrada/salida o los
datos visibles de su usuario. La segunda solo se confirma tras una respuesta correcta de
Google y con la misma revisión que se envió. Así un cambio durante el envío sigue pendiente,
aunque el reloj indique el mismo milisegundo. `sincronizado_en` conserva la fecha de confirmación.

Se consulta el índice de UUID de la pestaña y se escribe cada registro en su fila con
`spreadsheets.values.batchUpdate`. No se usa `append`. Un corte después de escribir y antes
de recibir respuesta conserva el pendiente local; al reintentar se busca el UUID y se
actualiza esa misma fila. La confirmación y la auditoría comparten una transacción SQLite.
Si falla esa transacción, se conserva la cola para reintentar. Los registros que falten en
Google vuelven a quedar pendientes; una pestaña borrada se puede recrear desde SQLite.
Un encabezado, origen o índice con UUID duplicados/filas vacías detiene el envío para revisar
la estructura, sin intentar corregirla sobrescribiendo contenido.

Cada intento procesa hasta **250 asistencias**, sin descartar el resto. El límite de esta
integración es **100 000 asistencias por pestaña**. Si se alcanza, configura otra hoja: esto
vuelve a poner todas las asistencias locales en la cola. Si hay más de 100 000 registros
locales, hará falta ampliar esta implementación o archivar los datos antes de completar la copia.

La automática revisa su estado cada 15 segundos y realiza como máximo un ciclo por minuto.
Los errores de red, 429 y fallos de Google usan espera exponencial de un minuto a una hora,
con hasta diez segundos adicionales de variación. Los errores permanentes de credencial,
permisos, destino o estructura suspenden los intentos hasta que se guarde otra configuración,
se importe una credencial o se solicite un reintento manual. La app comprueba la señal de red
del equipo y maneja también los fallos efectivos de Google; «Red disponible» no certifica
acceso a internet. No se ejecutan envíos con la aplicación cerrada.

Se admite **una aplicación escritora por base/origen**. No ejecutes simultáneamente copias
de la misma SQLite en dos equipos. Google Sheets no ofrece un bloqueo de filas en estas
operaciones; otra app o una persona que inserte, borre u ordene filas durante el envío puede
provocar conflictos. Este módulo no es una sincronización distribuida entre varias estaciones.
Cada base independiente crea una pestaña de origen diferente.

## Credenciales y permisos

La cuenta de servicio se valida como tal, con una clave RSA válida. La autenticación usa
`google-auth-library` con scope de Sheets y endpoints de Google establecidos por el programa.
Se ignoran URI de tokens y configuraciones de identidad externa de archivos importados.
El JSON se selecciona en `main`, con límite de 64 KB; el renderer no aporta rutas ni recibe claves.

La credencial mínima se cifra mediante la API asíncrona de `safeStorage` y se almacena en
`configuracion` como un valor cifrado. Los tokens quedan en memoria. Se rechaza el almacenamiento
sin protección del sistema. La protección depende del usuario y del sistema operativo;
no impide que otros programas con acceso a esa sesión utilicen sus privilegios.
[Seguridad y semántica de safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage).

Las copias SQLite incluyen ese valor cifrado, el destino, el UUID de origen y la cola. Al
cambiar de equipo o de cuenta del sistema puede ser necesario importar el JSON otra vez.
Guarda el archivo original fuera del repositorio, copias públicas e instalador. Los patrones
habituales de credenciales se excluyen de Git y del empaquetado; no sustituyen una revisión
antes de distribuir. Quitar la credencial la retira de la configuración activa, pero no revoca
la clave en Google ni la elimina de copias anteriores o páginas antiguas del WAL de SQLite.
Si quieres revocarla, elimínala también desde Google Cloud.

Solo ADMIN en acceso administrativo puede configurar, importar, quitar, pausar o iniciar
un envío manual. Las operaciones verifican ventana, frame, URL, argumentos y permisos en main.
Se auditan las configuraciones, cambios de cuenta y envíos, sin secretos. Los envíos automáticos
usan la autorización persistente de la configuración y pueden continuar después de cerrar
la sesión administrativa. Pausar interrumpe nuevos pasos y confirmaciones; una petición que
Google ya recibió puede terminar remotamente y quedar pendiente para el siguiente reintento.
Al salir de Electron se cancelan temporizadores y peticiones; ninguna respuesta tardía escribe
sobre una conexión SQLite cerrada.

El inicio público muestra solo estado, pendientes y última confirmación. No publica destino,
correo ni credencial. El panel administrativo muestra los errores con instrucciones sanitizadas,
sin respuestas internas de Google ni detalles privados de las solicitudes.

## Implementación y verificación

`main/sync/` contiene validación, repositorio, bóveda, cliente REST y servicio. Los canales
específicos están en `ipc/syncHandlers.js` y el puente `syncApi` del preload. El panel está en
`components/admin/SyncPanel.jsx`; el pie público consulta su estado por separado.

Referencias: [escritura por lotes](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/batchUpdate),
[batchUpdate de estructura](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate)
y [cuotas y reintentos](https://developers.google.com/workspace/sheets/api/limits).

Se verificaron **87 pruebas**, incluidas 19 de sincronización: permisos, enlaces, validación
JSON y cifrado mediante un adaptador de prueba, migración con datos existentes, revisión
concurrente, respuesta perdida tras escribir, no duplicación, recuperación de pestañas,
estructura alterada, cola de más de 250, crecimiento/límite remoto, pausa, apagado durante red,
backoff, errores permanentes, auditoría fallida, retirada de credencial e IPC.

En Electron macOS arm64 se verificaron **safeStorage real**, cifrado/descifrado y JSON importado
con el selector de archivo simulado. Se recorrieron configuración, envío manual, fallo sin red,
respuesta perdida, reintento sin duplicados, activación/pausa, retirada de credencial, auditoría,
estado público y diseños de 375, 800 y 1280 píxeles sin desbordamiento ni excepciones del renderer.
Las solicitudes de Sheets se interceptaron únicamente en la instancia de prueba y se respondieron
con una API en memoria. Ninguna credencial de prueba ni asistencia ficticia se guardó en la base real.

**Actualización posterior:** el usuario confirmó que realizó la sincronización con su hoja.
No se reutilizó su credencial en las pruebas de distribución. Windows y su instalador se
preparan en la fase 9; ver [distribucion-windows.md](distribucion-windows.md).
