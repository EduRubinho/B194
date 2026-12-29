# Asistente y acceso · Fase 4

Se conserva la paleta institucional de la pantalla principal: rojo `#b91c1c`, rojo activo
`#991b1b`, blanco `#ffffff`, fondo `#f3f4f6`, texto `#24272c` y secundario `#606975`.
Se mantiene Segoe UI/sistema y la alineación a la izquierda para una lectura clara.

El asistente reutiliza el encabezado y el reloj de Lima. Un único formulario central, de
máximo 680 px, solicita la identidad y la contraseña del primer administrador. Dos columnas
para nombres/apellidos y código/grado en escritorio; una columna en ventanas pequeñas.
La confirmación muestra el código creado y conduce al inicio público, sin dejar sesión abierta.

Los accesos existentes abren un diálogo compacto con código y contraseña. Tras validar,
el mismo espacio muestra la identidad y el rol. Administración exige autorización real de
ADMIN; la vista personal está disponible para ambos roles. Siempre hay una acción clara
para cerrar sesión. Los formularios tienen etiquetas, foco visible, errores descriptivos y
botones que indican cuándo se está procesando la solicitud.

```text
Primer inicio                        Uso habitual
Encabezado / reloj                   Inicio público
┌ Crear primer administrador ┐       ┌ Código / contraseña ┐
│ Nombres       Apellidos    │       │ Validar acceso      │
│ Código        Grado        │       └─────────────────────┘
│ Contraseña / confirmación  │       ┌ Identidad / rol      ┐
│ Crear administrador        │       │ Sesión autorizada   │
└────────────────────────────┘       │ Cerrar sesión        │
Confirmación → inicio público        └─────────────────────┘
```

Revisión contra el encargo: se usa la misma identidad y no se agrega un panel administrativo
completo en esta fase. Los permisos son independientes del grado. Ningún formulario simula
registros ni deja contraseñas visibles en una confirmación. Las funciones de asistencia y
gestión de personal seguirán en sus fases correspondientes.

## Continuidad en fase 5

El acceso personal conserva el diálogo y la identidad ya autenticada. Después del perfil,
un estado claro indica «En compañía» o «Fuera de compañía», seguido de la permanencia
actual o la última salida. Dos métricas presentan las horas de hoy y el acumulado; las
horas se calculan a partir de registros reales e incluyen la guardia en curso.

Un único botón principal ofrece la operación que corresponde: «Registrar entrada» o
«Registrar salida». No se usa un botón que alterne ambas operaciones en el servidor.
Tras guardar, se muestra una confirmación con fecha y hora y se vuelve automáticamente
al inicio a los cuatro segundos. La sesión ya queda revocada al confirmar la transacción.

```text
Asistencia / Identidad
Código / Grado
Estado: En compañía
Ingreso / Permanencia actual
┌ Horas de hoy ── Total acumulado ┐
└────────────────────────────────┘
[ Registrar salida ]
[ Cerrar sesión y volver ]

→ Salida registrada / Hora / Permanencia
→ Inicio público a los 4 segundos
```

Se mantiene la paleta, el tamaño de letra y el foco visible. El panel administrativo
continúa reservado para la fase 6. La consulta individual exige sesión y se limita al
usuario autenticado, independientemente de su rol o grado.
