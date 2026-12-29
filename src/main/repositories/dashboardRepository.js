const LIMA_OFFSET_MS = 5 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

// Lima mantiene UTC−5. El rango es [inicio, fin): excluye la medianoche siguiente.
export function getLimaDayRange(timestamp) {
  const localDate = new Date(timestamp - LIMA_OFFSET_MS)
  if (!Number.isFinite(localDate.getTime())) throw new TypeError('Fecha no válida.')

  const start =
    Date.UTC(localDate.getUTCFullYear(), localDate.getUTCMonth(), localDate.getUTCDate()) +
    LIMA_OFFSET_MS
  return { start, end: start + DAY_MS }
}

export function createDashboardRepository(database) {
  const selectCompany = database.prepare(
    "SELECT clave, valor FROM configuracion WHERE clave IN ('compania_nombre', 'compania_numero')"
  )
  const selectPresent = database.prepare(`
    SELECT a.id, u.codigo AS code, u.grado AS rank,
           trim(u.nombres || ' ' || u.apellidos) AS name, a.entrada_en AS enteredAt
    FROM asistencias a
    JOIN usuarios u ON u.id = a.usuario_id
    WHERE a.salida_en IS NULL
    ORDER BY a.entrada_en, u.codigo COLLATE NOCASE
  `)

  const selectCounts = database.prepare(`
    SELECT
      (SELECT count(*) FROM asistencias
        WHERE entrada_en >= @start AND entrada_en < @end) AS entriesToday,
      (SELECT count(*) FROM asistencias
        WHERE salida_en >= @start AND salida_en < @end) AS exitsToday
  `)

  // Una única instantánea para que la tabla y los contadores sean coherentes.
  const readSummary = database.transaction((timestamp) => ({
    company: (() => {
      const values = Object.fromEntries(selectCompany.all().map((row) => [row.clave, row.valor]))
      return {
        name: values.compania_nombre ?? 'Compañía de bomberos',
        number: values.compania_numero ?? ''
      }
    })(),
    personnel: selectPresent.all(),
    ...selectCounts.get(getLimaDayRange(timestamp)),
    asOf: timestamp
  }))

  return {
    getSummary(timestamp = Date.now()) {
      return readSummary(timestamp)
    }
  }
}
