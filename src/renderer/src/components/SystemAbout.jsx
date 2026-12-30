import { useId, useState } from 'react'
import { Info } from 'lucide-react'

export default function SystemAbout() {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="system-about-trigger"
        aria-label="Acerca del sistema"
        title="Acerca del sistema"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
      >
        <Info size={16} strokeWidth={1.7} aria-hidden="true" />
      </button>
      <div
        id={id}
        className="system-about-popover"
        popover="auto"
        role="dialog"
        aria-labelledby={`${id}-title`}
        onToggle={(event) => setOpen(event.nativeEvent.newState === 'open')}
      >
        <h2 id={`${id}-title`}>Sistema de Control de Asistencia</h2>
        <p className="system-about-version">Versión {window.appInfo?.version ?? '—'}</p>
        <hr />
        <p className="system-about-description">Diseño y desarrollo de software</p>
        <p className="system-about-author">
          <strong>Edu Rubinho Puma Ccama</strong>
        </p>
        <p className="system-about-location">Tacna, Perú · 2026</p>
      </div>
    </>
  )
}
