export const migrations = [
  {
    version: 1,
    up(database) {
      database.exec(`
        CREATE TABLE usuarios (
          id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
          codigo TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(trim(codigo)) > 0),
          grado TEXT NOT NULL CHECK (length(trim(grado)) > 0),
          nombres TEXT NOT NULL CHECK (length(trim(nombres)) > 0),
          apellidos TEXT NOT NULL CHECK (length(trim(apellidos)) > 0),
          contrasena_hash TEXT NOT NULL
            CHECK (length(contrasena_hash) = 60 AND contrasena_hash GLOB '$2[aby]$*'),
          rol TEXT NOT NULL DEFAULT 'BOMBERO' CHECK (rol IN ('BOMBERO', 'ADMIN')),
          activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
          creado_en INTEGER NOT NULL CHECK (creado_en >= 0),
          actualizado_en INTEGER NOT NULL CHECK (actualizado_en >= creado_en)
        ) STRICT;

        CREATE TABLE asistencias (
          id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
          usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
          entrada_en INTEGER NOT NULL CHECK (entrada_en >= 0),
          salida_en INTEGER CHECK (salida_en IS NULL OR salida_en >= entrada_en),
          sincronizado_en INTEGER CHECK (sincronizado_en IS NULL OR sincronizado_en >= 0),
          creado_en INTEGER NOT NULL CHECK (creado_en >= 0),
          actualizado_en INTEGER NOT NULL CHECK (actualizado_en >= creado_en)
        ) STRICT;

        CREATE UNIQUE INDEX idx_asistencia_abierta
          ON asistencias(usuario_id) WHERE salida_en IS NULL;
        CREATE INDEX idx_asistencias_entrada ON asistencias(entrada_en);
        CREATE INDEX idx_asistencias_salida ON asistencias(salida_en)
          WHERE salida_en IS NOT NULL;
        CREATE INDEX idx_asistencias_usuario ON asistencias(usuario_id, entrada_en);

        CREATE TABLE auditoria (
          id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
          usuario_id TEXT REFERENCES usuarios(id) ON DELETE RESTRICT,
          accion TEXT NOT NULL CHECK (length(trim(accion)) > 0),
          entidad TEXT NOT NULL CHECK (length(trim(entidad)) > 0),
          entidad_id TEXT NOT NULL CHECK (length(trim(entidad_id)) > 0),
          datos_anteriores TEXT CHECK (datos_anteriores IS NULL OR json_valid(datos_anteriores)),
          datos_nuevos TEXT CHECK (datos_nuevos IS NULL OR json_valid(datos_nuevos)),
          creado_en INTEGER NOT NULL CHECK (creado_en >= 0)
        ) STRICT;
        CREATE INDEX idx_auditoria_fecha ON auditoria(creado_en);
        CREATE INDEX idx_auditoria_entidad ON auditoria(entidad, entidad_id);

        CREATE TABLE configuracion (
          clave TEXT PRIMARY KEY NOT NULL CHECK (length(trim(clave)) > 0),
          valor TEXT NOT NULL,
          actualizado_en INTEGER NOT NULL CHECK (actualizado_en >= 0)
        ) STRICT;
      `)

      database
        .prepare(
          `
        INSERT INTO configuracion (clave, valor, actualizado_en) VALUES (?, ?, ?)
      `
        )
        .run('zona_horaria', 'America/Lima', Date.now())
    }
  },
  {
    version: 2,
    up(database) {
      database.exec(`
        ALTER TABLE asistencias ADD COLUMN version_sincronizacion INTEGER NOT NULL DEFAULT 1 CHECK (version_sincronizacion > 0);
        ALTER TABLE asistencias ADD COLUMN version_sincronizada INTEGER NOT NULL DEFAULT 0 CHECK (version_sincronizada >= 0);
        UPDATE asistencias SET sincronizado_en=NULL;
        CREATE INDEX idx_asistencias_pendientes ON asistencias(actualizado_en,id)
          WHERE version_sincronizada <> version_sincronizacion;
        CREATE TRIGGER asistencia_cambio_sync AFTER UPDATE OF entrada_en,salida_en,usuario_id ON asistencias
        WHEN OLD.entrada_en IS NOT NEW.entrada_en OR OLD.salida_en IS NOT NEW.salida_en OR OLD.usuario_id IS NOT NEW.usuario_id
        BEGIN
          UPDATE asistencias SET version_sincronizacion=OLD.version_sincronizacion+1,sincronizado_en=NULL WHERE id=NEW.id;
        END;
        CREATE TRIGGER personal_cambio_sync AFTER UPDATE OF codigo,grado,nombres,apellidos ON usuarios
        WHEN OLD.codigo IS NOT NEW.codigo OR OLD.grado IS NOT NEW.grado OR OLD.nombres IS NOT NEW.nombres OR OLD.apellidos IS NOT NEW.apellidos
        BEGIN
          UPDATE asistencias SET version_sincronizacion=version_sincronizacion+1,sincronizado_en=NULL WHERE usuario_id=NEW.id;
        END;
      `)
    }
  }
]

export function runMigrations(database) {
  const currentVersion = database.pragma('user_version', { simple: true })
  const latestVersion = migrations.at(-1)?.version ?? 0

  if (currentVersion > latestVersion) {
    throw new Error('La base de datos pertenece a una versión más reciente de la aplicación.')
  }

  for (const migration of migrations) {
    if (migration.version <= currentVersion) continue

    database
      .transaction(() => {
        migration.up(database)
        database.pragma(`user_version = ${migration.version}`)
      })
      .immediate()
  }
}
