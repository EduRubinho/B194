import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export default function FormField({ id, label, hint, error, type = 'text', ...inputProps }) {
  const [visible, setVisible] = useState(false)
  const isPassword = type === 'password'
  const descriptionId = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  const VisibilityIcon = visible ? EyeOff : Eye

  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrapper">
        <input
          {...inputProps}
          id={id}
          type={isPassword && visible ? 'text' : type}
          className={isPassword ? 'form-input password-input' : 'form-input'}
          aria-describedby={descriptionId}
          aria-invalid={Boolean(error)}
        />
        {isPassword && (
          <button
            type="button"
            className="password-visibility"
            onClick={() => setVisible((value) => !value)}
            aria-label={`${visible ? 'Ocultar' : 'Mostrar'} ${label.toLowerCase()}`}
            aria-pressed={visible}
            disabled={inputProps.disabled}
          >
            <VisibilityIcon size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {error ? (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="field-hint">
            {hint}
          </p>
        )
      )}
    </div>
  )
}
