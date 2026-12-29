// API determinista en memoria. No realiza solicitudes ni contiene credenciales de Google.
export function createFakeSheets() {
  const sheets = new Map(),
    calls = []
  let afterWrite = null,
    beforeRequest = null
  async function request(args) {
    const { method, path, body } = args
    calls.push(structuredClone({ method, path, body }))
    if (beforeRequest) await beforeRequest(args)
    if (method === 'GET' && !path.includes('/values:')) {
      return {
        sheets: [...sheets.values()].map((sheet) => ({
          properties: structuredClone(sheet.properties)
        }))
      }
    }
    if (method === 'POST' && path.includes(':batchUpdate') && !path.includes('/values:')) {
      for (const item of body.requests) {
        if (item.addSheet) {
          const properties = structuredClone(item.addSheet.properties)
          if (sheets.has(properties.title))
            throw Object.assign(new Error('Duplicate'), { status: 400 })
          sheets.set(properties.title, { properties, rows: [] })
        }
        if (item.updateCells) {
          const sheet = [...sheets.values()].find(
            (s) => s.properties.sheetId === item.updateCells.start.sheetId
          )
          sheet.rows = item.updateCells.rows.map((row) =>
            row.values.map((cell) => cell.userEnteredValue.stringValue)
          )
        }
        if (item.updateSheetProperties) {
          const sheet = [...sheets.values()].find(
            (s) => s.properties.sheetId === item.updateSheetProperties.properties.sheetId
          )
          Object.assign(
            sheet.properties.gridProperties,
            item.updateSheetProperties.properties.gridProperties
          )
        }
      }
      return {}
    }
    if (method === 'GET' && path.includes('/values:batchGet')) {
      const params = new URLSearchParams(path.split('?')[1])
      const title = params.getAll('ranges')[0].match(/^'(.+)'!/)[1]
      const sheet = sheets.get(title)
      return {
        valueRanges: [
          { values: structuredClone(sheet.rows.slice(0, 2)) },
          { values: sheet.rows.slice(2).map((row) => (row?.[0] ? [row[0]] : [])) }
        ]
      }
    }
    if (method === 'POST' && path.includes('/values:batchUpdate')) {
      for (const update of body.data) {
        const [, title, row] = update.range.match(/^'(.+)'!A(\d+):L\d+$/)
        sheets.get(title).rows[Number(row) - 1] = structuredClone(update.values[0])
      }
      if (afterWrite) await afterWrite(args)
      return {
        totalUpdatedRows: body.data.length,
        responses: body.data.map((r) => ({ updatedRows: 1, updatedRange: r.range }))
      }
    }
    throw new Error('Unexpected API call')
  }
  return {
    sheets,
    calls,
    request,
    afterWrite: (value) => {
      afterWrite = value
    },
    beforeRequest: (value) => {
      beforeRequest = value
    }
  }
}
