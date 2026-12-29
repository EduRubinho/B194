import { useCallback, useState } from 'react'

export const emptyAttendanceFilters = {
  fromDate: '',
  toDate: '',
  code: '',
  name: '',
  rank: '',
  status: 'all'
}
export function useAttendanceFilters() {
  const [draft, setDraft] = useState(emptyAttendanceFilters)
  const [applied, setApplied] = useState(emptyAttendanceFilters)
  const [page, setPage] = useState(1)
  const dirty = JSON.stringify(draft) !== JSON.stringify(applied)
  const apply = useCallback(
    (event) => {
      event.preventDefault()
      setApplied({ ...draft, code: draft.code.trim(), name: draft.name.trim() })
      setDraft({ ...draft, code: draft.code.trim(), name: draft.name.trim() })
      setPage(1)
    },
    [draft]
  )
  function clear() {
    setDraft(emptyAttendanceFilters)
    setApplied(emptyAttendanceFilters)
    setPage(1)
  }
  return { draft, setDraft, applied, page, setPage, dirty, apply, clear }
}
