import { normalizeSearch } from '../services/attendanceFilters.js'

const PAGE_SIZE = 25
const pattern = (value) => `%${normalizeSearch(value).replace(/[\\%_]/g, '\\$&')}%`
const common = `WITH matched AS (
 SELECT a.id,a.usuario_id AS userId,u.codigo AS code,u.grado AS rank,
 trim(u.nombres || ' ' || u.apellidos) AS name,a.entrada_en AS enteredAt,
 a.salida_en AS exitedAt,a.actualizado_en AS updatedAt,
 max(0,min(coalesce(a.salida_en,@asOf),@asOf)-a.entrada_en) AS durationMilliseconds,
 max(0,min(coalesce(a.salida_en,@asOf),@asOf,@end)-max(a.entrada_en,@start)) AS periodMilliseconds
 FROM asistencias a JOIN usuarios u ON u.id=a.usuario_id
 WHERE a.entrada_en <= @asOf AND a.entrada_en < @end
 AND (min(coalesce(a.salida_en,@asOf),@asOf)>@start OR
      (a.entrada_en >= @start AND a.salida_en=a.entrada_en) OR
      (a.salida_en IS NULL AND a.entrada_en=@asOf AND a.entrada_en>=@start))
 AND (@code='' OR search_text(u.codigo) LIKE @codePattern ESCAPE '\\')
 AND (@name='' OR search_text(trim(u.nombres || ' ' || u.apellidos)) LIKE @namePattern ESCAPE '\\')
 AND (@rank='' OR search_text(u.grado)=@rank)
 AND (@query='' OR search_text(u.codigo) LIKE @queryPattern ESCAPE '\\' OR
      search_text(trim(u.nombres || ' ' || u.apellidos)) LIKE @queryPattern ESCAPE '\\')
 AND (@status='all' OR (@status='open' AND a.salida_en IS NULL) OR (@status='closed' AND a.salida_en IS NOT NULL))
)`
const groups = `SELECT userId,code,rank,name,count(*) AS attendanceCount,
 sum(exitedAt IS NULL) AS openCount,sum(exitedAt IS NOT NULL) AS closedCount,
 sum(durationMilliseconds) AS durationMilliseconds,sum(periodMilliseconds) AS periodMilliseconds
 FROM matched GROUP BY userId ORDER BY code COLLATE NOCASE,userId`
export function createAttendanceReportRepository(database) {
  const summaryStatement = database.prepare(
    common +
      ` SELECT count(*) AS attendanceCount,count(DISTINCT userId) AS userCount,
    coalesce(sum(exitedAt IS NULL),0) AS openCount,coalesce(sum(exitedAt IS NOT NULL),0) AS closedCount,
    coalesce(sum(durationMilliseconds),0) AS durationMilliseconds,coalesce(sum(periodMilliseconds),0) AS periodMilliseconds FROM matched`
  )
  const history = database.prepare(
    common + ' SELECT * FROM matched ORDER BY enteredAt DESC,id LIMIT @limit OFFSET @offset'
  )
  const people = database.prepare(common + ' ' + groups + ' LIMIT @limit OFFSET @offset')
  const allHistory = database.prepare(common + ' SELECT * FROM matched ORDER BY enteredAt DESC,id')
  const allPeople = database.prepare(common + ' ' + groups)
  function parameters(criteria, asOf) {
    const { filters: f, start, end, page } = criteria
    return {
      asOf,
      start,
      end,
      code: f.code,
      name: f.name,
      rank: normalizeSearch(f.rank),
      query: f.query,
      status: f.status,
      codePattern: pattern(f.code),
      namePattern: pattern(f.name),
      queryPattern: pattern(f.query),
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE
    }
  }
  function snapshot(criteria, asOf, mode = 'history') {
    const params = parameters(criteria, asOf)
    const summary = summaryStatement.get(params)
    const base = {
      filters: criteria.filters,
      asOf,
      summary,
      page: criteria.page,
      pageSize: PAGE_SIZE
    }
    if (mode === 'all')
      return { ...base, rows: allHistory.all(params), people: allPeople.all(params) }
    return {
      ...base,
      total: mode === 'history' ? summary.attendanceCount : summary.userCount,
      rows: (mode === 'history' ? history : people).all(params)
    }
  }
  return {
    snapshot,
    count: (criteria, asOf) => summaryStatement.get(parameters(criteria, asOf)).attendanceCount,
    getFilterOptions: () => ({
      ranks: database
        .prepare('SELECT DISTINCT grado AS rank FROM usuarios ORDER BY grado COLLATE NOCASE')
        .all()
        .map((row) => row.rank)
    })
  }
}
