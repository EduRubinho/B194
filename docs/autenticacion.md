# Usuarios, autenticación y roles · Fase 4

## Primer inicio

Al abrir una base sin usuarios se muestra el asistente. Solicita nombres, apellidos, código,
grado, contraseña y confirmación. Crea una cuenta activa con rol `ADMIN`; el cliente no puede
elegir otro rol ni proporcionar un identificador. El ID se genera con `crypto.randomUUID()`.
El grado es un dato independiente de los permisos.

La contraseña se procesa con bcryptjs en `main`, de forma asíncrona, con coste 12. Se exige
una frase de al menos 12 caracteres y se rechazan entradas que superen los 72 bytes UTF-8
para evitar el truncamiento de bcrypt. La contraseña no se recorta ni se normaliza.
Referencia: [bcryptjs](https://www.npmjs.com/package/bcryptjs).

La creación del usuario y el evento `CREAR_ADMIN_INICIAL` de auditoría ocurren en una sola
transacción. La auditoría contiene solo el perfil público, sin contraseña ni hash.
Un bloqueo en memoria evita solicitudes simultáneas, y la transacción vuelve a comprobar
que la tabla siga vacía antes de insertar.

El asistente no vuelve a habilitarse si existe cualquier usuario, incluso si está desactivado
o no es administrador. Así no se puede usar el asistente para obtener privilegios en una base
ya configurada. No existe una contraseña predeterminada ni un mecanismo anónimo de restablecimiento.

Después de crear la cuenta, se muestra una confirmación y se vuelve al inicio público, sin
iniciar sesión automáticamente. La base real no contiene usuarios de prueba; el administrador
inicial debe registrar sus propios datos en el asistente.

## Accesos

| Acceso                                      | BOMBERO activo    | ADMIN activo                               |
| ------------------------------------------- | ----------------- | ------------------------------------------ |
| Pantalla principal y resumen público        | Sin autenticación | Sin autenticación                          |
| Asistencia: autenticación y perfil personal | Permitido         | Permitido                                  |
| Sesión administrativa                       | Denegado          | Permitido tras ingresar por Administración |

Los botones solicitan código y contraseña. Los códigos se convierten a mayúsculas y admiten
hasta 20 letras ASCII, números, guiones y guiones bajos. El servidor comprueba los campos y
rechaza claves adicionales como `role` o `userId`.

Un código desconocido, una contraseña incorrecta y una cuenta inactiva devuelven el mismo
mensaje. Los códigos desconocidos también realizan una comparación bcrypt con un hash de
relleno aleatorio. Tras cinco fallos para un código, ese código se bloquea durante un minuto;
los fallos anteriores se descartan al terminar el bloqueo o pasar cinco minutos. Los intentos
se conservan solo mientras la aplicación está abierta, no sobreviven a un reinicio.

## Sesiones y permisos

Las sesiones se guardan únicamente en memoria del proceso principal y se vinculan al ID
real de la ventana. No se entregan tokens al renderer ni se usan localStorage o sessionStorage.
El perfil público incluye identidad y rol; nunca contraseñas ni hashes.

- Asistencia: duración fija de 2 minutos.
- Administración: duración fija de 15 minutos.
- Cierre explícito, recarga, cierre de ventana, caída del renderer o salida de Electron:
  la sesión se invalida.
- Cada consulta de sesión comprueba que la cuenta siga activa y que su hash y fecha de
  actualización no hayan cambiado. El acceso administrativo vuelve a verificar el rol.
- Una sesión abierta desde Asistencia no habilita la administración, incluso para un ADMIN;
  este debe autenticarse desde el acceso administrativo.
- Un nuevo intento termina cualquier sesión anterior. Cancelar mientras se compara bcrypt
  invalida la operación pendiente para que una respuesta tardía no reabra la sesión.

El diálogo consulta la sesión cada diez segundos y al cumplirse su vencimiento. Muestra
el tiempo restante. El servidor es quien autoriza la sesión; el reloj y el rol mostrados
en React no conceden permisos. Las operaciones futuras deben llamar a `requireSession`
y, cuando corresponda, exigir el alcance administrativo.

## IPC

El preload expone métodos concretos en `authApi`:

```text
getSetupStatus()          → ¿Es necesario configurar el primer usuario?
setupInitialAdmin(data)   → Crear primer administrador, una sola vez
login(credentials)       → Validar credenciales y alcance
getSession()             → Obtener la sesión de esta ventana
getAdminSession()        → Exigir ADMIN y alcance administrativo
logout()                 → Revocar la sesión y los accesos pendientes
```

Todos los canales verifican ventana, frame principal, URL y cantidad de argumentos.
Los canales con datos validan además su estructura y contenido. Los fallos esperados
se devuelven como `{ ok: false, code, error, field }`; los errores internos se sanitizan
sin registrar contraseñas, hashes ni el contenido de los formularios.

La validación del remitente se comparte con el resumen público en `ipc/trustedSender.js`.
Referencia: [seguridad de IPC en Electron](https://www.electronjs.org/docs/latest/tutorial/security).

## Archivos y alcance

- `services/authService.js`: hashes, sesiones, limitación de intentos y permisos.
- `services/authValidation.js`: validación de formularios en el proceso principal.
- `repositories/userRepository.js`: consultas de usuarios y alta inicial con auditoría.
- `ipc/authHandlers.js`: canales específicos de autenticación.
- `pages/SetupPage.jsx`: asistente del primer administrador.
- `components/AuthDialog.jsx`: formulario de acceso, perfil y cierre de sesión.
- `components/FormField.jsx`: etiquetas, errores y visibilidad opcional de contraseña.

Se reutiliza el esquema de la versión 1; no es necesaria una migración adicional.
La fase 4 implementó el alta inicial y la autenticación. Entradas, salidas y consulta de horas
ya están disponibles desde la fase 5; ver [asistencias.md](asistencias.md). Crear, editar y desactivar más usuarios, restablecer contraseñas y
el panel administrativo ya están disponibles desde la fase 6; ver [administracion.md](administracion.md).

## Verificación

`npm test` ejecuta actualmente 55 pruebas: diez de SQLite/IPC, doce de autenticación,
quince de asistencias y dieciocho de administración/backup.
Cubren el alta inicial, validación y límites de contraseña, concurrencia, rollback de auditoría,
roles, cuentas inactivas, vencimiento, revocación, bloqueo temporal, cancelación y origen IPC.
Los tests usan bcrypt con coste reducido exclusivamente en bases temporales; el código
iniciado por Electron utiliza coste 12.

En una instancia de Electron con `userData` temporal se comprobó el flujo del asistente,
la confirmación de contraseña, el hash real, ADMIN en ambos accesos, rechazo de BOMBERO en
Administración, acceso personal sin red, Escape con retorno del foco y revocación al recargar.
La cuenta real del usuario no se creó ni se alteró durante estas pruebas.
