import { Button } from './Button';
import { isEscape, useShortcuts } from '../hooks/useShortcuts';

/** A centered dialog with stacked choices, full width so long labels never wrap (NFR-6). The last one is Cancel. */
export function ChoiceDialog({
  title,
  body,
  choices,
  cancelLabel,
  onCancel,
}: {
  title: string;
  body: string;
  choices: { label: string; onClick: () => void; secondary?: boolean }[];
  cancelLabel: string;
  onCancel: () => void;
}) {
  useShortcuts(title, [{ keys: 'Esc', label: cancelLabel, match: isEscape, run: onCancel, whileTyping: true }], { modal: true });
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-6" onClick={onCancel}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="flex w-full max-w-sm flex-col gap-3 rounded-[24px] bg-bg p-5 ring-1 ring-border"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="m-0 text-xl font-extrabold">{title}</h2>
        <p className="m-0 text-[15px] leading-snug text-text-2">{body}</p>
        <div className="mt-2 flex flex-col gap-2">
          {choices.map((c, i) => (
            <Button key={c.label} variant={c.secondary ? 'secondary' : undefined} onClick={c.onClick} autoFocus={i === 0}>
              {c.label}
            </Button>
          ))}
          <Button variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
