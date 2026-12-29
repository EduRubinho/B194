import ExcelJS from 'exceljs'
import { setImmediate } from 'node:timers/promises'

const DAY = 86400000
const limaDate = (timestamp) => new Date(timestamp - 5 * 3600000)
const dateFormat = 'dd/mm/yyyy hh:mm:ss'
const durationFormat = '[h]:mm:ss'
const statusLabels = { all: 'Todas', open: 'En curso', closed: 'Cerradas' }
function sheet(workbook, name, title, company, headers, widths, asOf) {
  const result = workbook.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 6, xSplit: 1 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '1:6'
    }
  })
  result.columns = widths.map((width) => ({ width }))
  for (const [index, value] of [
    title,
    `${company.name}${company.number ? ' N.° ' + company.number : ''}`,
    'Fechas y horas de Lima, Perú · UTC−05:00'
  ].entries()) {
    result.mergeCells(index + 1, 1, index + 1, headers.length)
    result.getCell(index + 1, 1).value = value
  }
  result.getRow(1).height = 30
  result.getCell('A1').font = { size: 18, bold: true, color: { argb: 'FFB91C1C' } }
  result.getCell('A2').font = { size: 12, bold: true }
  result.getCell('A4').value = 'Corte de cálculo'
  result.getCell('B4').value = limaDate(asOf)
  result.getCell('B4').numFmt = dateFormat
  result.getRow(6).values = headers
  result.getRow(6).height = 32
  result.getRow(6).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF24272C' } }
    cell.alignment = { vertical: 'middle', wrapText: true }
  })
  result.headerFooter.oddFooter = 'Página &P de &N'
  return result
}
function finish(sheet, columns, lastDataRow) {
  if (lastDataRow >= 7)
    sheet.autoFilter = { from: { row: 6, column: 1 }, to: { row: lastDataRow, column: columns } }
}
export async function buildAttendanceWorkbook(snapshot, authorize = () => {}) {
  const { rows, people, summary, company, actor, filters, asOf } = snapshot
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Control de asistencia'
  workbook.created = new Date(asOf)
  workbook.modified = new Date(asOf)
  const overview = sheet(
    workbook,
    'Resumen',
    'Horas de servicio por integrante',
    company,
    [
      'Código',
      'Grado',
      'Nombre completo',
      'Asistencias',
      'Cerradas',
      'En curso',
      'Horas en periodo',
      'Horas decimales en periodo',
      'Permanencia completa'
    ],
    [16, 23, 40, 15, 14, 14, 23, 25, 25],
    asOf
  )
  for (const [index, person] of people.entries()) {
    if (index % 500 === 0) {
      await setImmediate()
      authorize()
    }
    overview.addRow([
      String(person.code),
      person.rank,
      person.name,
      person.attendanceCount,
      person.closedCount,
      person.openCount,
      person.periodMilliseconds / DAY,
      person.periodMilliseconds / 3600000,
      person.durationMilliseconds / DAY
    ])
  }
  finish(overview, 9, overview.rowCount)
  overview.addRow([
    'TOTAL',
    '',
    '',
    summary.attendanceCount,
    summary.closedCount,
    summary.openCount,
    summary.periodMilliseconds / DAY,
    summary.periodMilliseconds / 3600000,
    summary.durationMilliseconds / DAY
  ]).font = { bold: true }
  for (const col of [7, 9]) overview.getColumn(col).numFmt = durationFormat
  overview.getColumn(8).numFmt = '0.00'
  const detail = sheet(
    workbook,
    'Asistencias',
    'Detalle de asistencias',
    company,
    [
      'Código',
      'Grado',
      'Nombre completo',
      'Ingreso (Lima)',
      'Salida (Lima)',
      'Estado',
      'Permanencia completa',
      'Horas en periodo',
      'Horas decimales en periodo',
      'ID de asistencia'
    ],
    [16, 23, 40, 24, 24, 15, 25, 23, 25, 40],
    asOf
  )
  for (const [index, record] of rows.entries()) {
    if (index % 500 === 0) {
      await setImmediate()
      authorize()
    }
    detail.addRow([
      String(record.code),
      record.rank,
      record.name,
      limaDate(record.enteredAt),
      record.exitedAt === null ? null : limaDate(record.exitedAt),
      record.exitedAt === null ? 'En curso' : 'Cerrada',
      record.durationMilliseconds / DAY,
      record.periodMilliseconds / DAY,
      record.periodMilliseconds / 3600000,
      record.id
    ])
  }
  for (const col of [4, 5]) detail.getColumn(col).numFmt = dateFormat
  for (const col of [7, 8]) detail.getColumn(col).numFmt = durationFormat
  detail.getColumn(9).numFmt = '0.00'
  finish(detail, 10, detail.rowCount)
  const criteria = sheet(
    workbook,
    'Criterios',
    'Criterios del reporte',
    company,
    ['Criterio', 'Valor'],
    [34, 110],
    asOf
  )
  for (const row of [
    ['Generado por', `${actor.code} · ${actor.name}`],
    ['Corte UTC', new Date(asOf).toISOString()],
    ['Desde (día de Lima)', filters.fromDate || 'Sin límite inicial'],
    ['Hasta (día de Lima)', filters.toDate || 'Sin límite final'],
    ['Código contiene', filters.code || 'Todos'],
    ['Nombre contiene', filters.name || 'Todos'],
    ['Grado', filters.rank || 'Todos'],
    ['Estado', statusLabels[filters.status]],
    ['Búsqueda general', filters.query || 'Sin filtro'],
    ['Asistencias', summary.attendanceCount],
    ['Integrantes', summary.userCount],
    [
      'Selección',
      'Guardias que se superponen con el periodo. El día final se incluye completo. Las guardias de duración cero se incluyen si su ingreso cae en el periodo.'
    ],
    [
      'Horas en periodo',
      'Duración recortada a los límites elegidos; las guardias en curso se calculan hasta el corte del reporte.'
    ],
    [
      'Permanencia completa',
      'Duración de cada guardia completa hasta su salida o el corte. Puede incluir tiempo fuera del periodo.'
    ],
    [
      'Horas decimales',
      'Cálculo exacto en milisegundos dividido entre 3 600 000. Se muestran dos decimales, sin redondear cada registro para sumar.'
    ],
    [
      'Datos del personal',
      'Nombres, códigos y grados vigentes al generar el archivo, incluidos los de cuentas desactivadas.'
    ],
    [
      'Alcance',
      'Todos los registros coincidentes, sin limitarse a la página visible. No modifica las asistencias.'
    ]
  ])
    criteria.addRow(row)
  criteria.getColumn(2).alignment = { wrapText: true, vertical: 'top' }
  for (let i = 7; i <= criteria.rowCount; i++) criteria.getRow(i).height = 44
  authorize()
  return workbook
}
