import { randomInt } from 'node:crypto'
import { JWT } from 'google-auth-library'
import { SyncError } from './syncErrors.js'

export const MAX_REMOTE_ROWS = 100000
export const SYNC_HEADERS = [
  'ID asistencia',
  'ID integrante',
  'Código',
  'Grado',
  'Nombre completo',
  'Ingreso (Lima)',
  'Salida (Lima)',
  'Estado',
  'Permanencia (horas)',
  'Actualizado (UTC)',
  'Versión',
  'Origen'
]
export const syncSheetTitle = (sourceId) => `Asistencias_${sourceId}`
const localTime = (timestamp) =>
  new Date(timestamp - 5 * 3600000).toISOString().replace('T', ' ').replace('Z', '')
export function toGoogleRow(row, sourceId) {
  return [
    row.id,
    row.userId,
    row.code,
    row.rank,
    row.name,
    localTime(row.enteredAt),
    row.exitedAt === null ? '' : localTime(row.exitedAt),
    row.exitedAt === null ? 'En curso' : 'Cerrada',
    row.exitedAt === null ? '' : (row.exitedAt - row.enteredAt) / 3600000,
    new Date(row.updatedAt).toISOString(),
    row.version,
    sourceId
  ]
}
export function createGoogleSheetsClient({ credential, request }) {
  const auth = request
    ? null
    : new JWT({
        email: credential.client_email,
        key: credential.private_key,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
        transporterOptions: { timeout: 20000, retry: false }
      })
  const transport =
    request ??
    (async ({ method, path, body, signal }) => {
      const result = await auth.request({
        url: `https://sheets.googleapis.com/v4/spreadsheets/${path}`,
        method,
        data: body,
        signal,
        timeout: 20000,
        retry: false
      })
      return result.data
    })
  return {
    async upsert({ spreadsheetId, sourceId, rows = [], selectRows, signal, verify = () => {} }) {
      const id = encodeURIComponent(spreadsheetId),
        title = syncSheetTitle(sourceId)
      const range = (part) => `'${title}'!${part}`
      async function call(method, path, body) {
        verify()
        if (signal?.aborted) throw new SyncError('SYNC_CANCELLED')
        const result = await transport({ method, path, body, signal })
        verify()
        if (signal?.aborted) throw new SyncError('SYNC_CANCELLED')
        return result
      }
      const metadata = await call(
        'GET',
        `${id}?fields=sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))`
      )
      if (!Array.isArray(metadata.sheets)) throw new SyncError('REMOTE_STRUCTURE')
      let sheet = metadata.sheets.find((s) => s.properties?.title === title)?.properties
      if (!sheet) {
        const sheetId = randomInt(1, 2147483647)
        const cell = (value) => ({ userEnteredValue: { stringValue: value } })
        await call('POST', `${id}:batchUpdate`, {
          requests: [
            {
              addSheet: {
                properties: {
                  sheetId,
                  title,
                  gridProperties: { rowCount: 1000, columnCount: 12, frozenRowCount: 2 }
                }
              }
            },
            {
              updateCells: {
                start: { sheetId, rowIndex: 0, columnIndex: 0 },
                rows: [
                  { values: ['ASISTENCIA_LOCAL_V1', sourceId].map(cell) },
                  { values: SYNC_HEADERS.map(cell) }
                ],
                fields: 'userEnteredValue'
              }
            }
          ]
        })
        sheet = { sheetId, gridProperties: { rowCount: 1000, columnCount: 12 } }
      }
      if (
        !sheet.gridProperties ||
        sheet.gridProperties.rowCount < 3 ||
        sheet.gridProperties.columnCount < 12
      )
        throw new SyncError('REMOTE_STRUCTURE')
      if (sheet.gridProperties?.rowCount > MAX_REMOTE_ROWS + 2) throw new SyncError('REMOTE_LIMIT')
      const params = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' })
      params.append('ranges', range('A1:L2'))
      params.append(
        'ranges',
        range(`A3:A${Math.min(sheet.gridProperties.rowCount, MAX_REMOTE_ROWS + 2)}`)
      )
      const remote = await call('GET', `${id}/values:batchGet?${params}`)
      const header = remote.valueRanges?.[0]?.values,
        existing = remote.valueRanges?.[1]?.values ?? []
      if (
        header?.[0]?.[0] !== 'ASISTENCIA_LOCAL_V1' ||
        header?.[0]?.[1] !== sourceId ||
        JSON.stringify(header?.[1]) !== JSON.stringify(SYNC_HEADERS)
      )
        throw new SyncError('REMOTE_STRUCTURE')
      const indexes = new Map()
      existing.forEach((values, offset) => {
        const uuid = values[0]
        if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid) || indexes.has(uuid))
          throw new SyncError('REMOTE_STRUCTURE')
        indexes.set(uuid, offset + 3)
      })
      if (selectRows) rows = selectRows(new Set(indexes.keys()))
      let nextRow = existing.length + 3
      const updates = rows.map((row) => {
        const remoteRow = indexes.get(row.id) ?? nextRow++
        if (remoteRow > MAX_REMOTE_ROWS + 2) throw new SyncError('REMOTE_LIMIT')
        return { range: range(`A${remoteRow}:L${remoteRow}`), values: [toGoogleRow(row, sourceId)] }
      })
      const neededRows = nextRow - 1
      if (neededRows > sheet.gridProperties.rowCount) {
        await call('POST', `${id}:batchUpdate`, {
          requests: [
            {
              updateSheetProperties: {
                properties: {
                  sheetId: sheet.sheetId,
                  gridProperties: {
                    rowCount: Math.min(
                      MAX_REMOTE_ROWS + 2,
                      Math.max(neededRows, sheet.gridProperties.rowCount + 1000)
                    )
                  }
                },
                fields: 'gridProperties.rowCount'
              }
            }
          ]
        })
      }
      if (updates.length) {
        const response = await call('POST', `${id}/values:batchUpdate`, {
          valueInputOption: 'RAW',
          data: updates,
          includeValuesInResponse: false
        })
        if (
          !Array.isArray(response.responses) ||
          response.responses.length !== updates.length ||
          response.totalUpdatedRows !== updates.length
        )
          throw new SyncError('REMOTE_STRUCTURE')
      }
      return { rowCount: updates.length, sheetTitle: title }
    }
  }
}
