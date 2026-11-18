import { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'danger' | 'warn' | 'primary';
  inputLabel?: string;
  inputPlaceholder?: string;
  inputDefaultValue?: string;
  inputRequired?: boolean;
  busy?: boolean;
  onConfirm: (inputValue: string) => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  tone = 'warn',
  inputLabel,
  inputPlaceholder,
  inputDefaultValue = '',
  inputRequired = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [val, setVal] = useState(inputDefaultValue);
  const canConfirm = !busy && (!inputRequired || val.trim().length > 0);

  return (
    <div className="adm-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="adm-confirm-title">
      <div className="adm-confirm-card">
        <div className="adm-confirm-head">
          <span className={`adm-confirm-icon tone-${tone}`}>
            <AlertTriangle size={18} />
          </span>
          <h3 id="adm-confirm-title">{title}</h3>
          <button type="button" className="adm-icon-btn" onClick={onCancel} disabled={busy} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p className="adm-confirm-desc">{description}</p>

        {inputLabel && (
          <label className="adm-field" style={{ marginTop: 12 }}>
            <span>{inputLabel}</span>
            <input
              autoFocus
              value={val}
              placeholder={inputPlaceholder}
              onChange={(e) => setVal(e.target.value)}
            />
          </label>
        )}

        <div className="adm-confirm-actions">
          <button type="button" className="adm-btn adm-btn-ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`adm-btn ${tone === 'danger' ? 'adm-btn-danger' : tone === 'warn' ? 'adm-btn-amber' : 'adm-btn-primary'}`}
            disabled={!canConfirm}
            onClick={() => onConfirm(val.trim())}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
