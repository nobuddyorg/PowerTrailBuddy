'use client';

import { Icon } from '../Icon';
import { buttonClasses, type ButtonVariant } from '../ui/classes';

// Extensions and the types Android's file picker and share sheet report for them.
const ACCEPT =
  '.zip,.gpx,.xml,application/zip,application/x-zip-compressed,application/gpx+xml,application/xml,text/xml';

interface ImportButtonProps {
  label: string;
  onFiles: (files: File[]) => void;
  disabled: boolean;
  variant?: ButtonVariant;
  className?: string;
  /** The file types to offer; a Pocket Query's by default. */
  accept?: string;
  /** Whether several files can be chosen at once; they can by default. */
  multiple?: boolean;
  testId?: string;
}

/** A file input dressed as a button: a real, focusable input, so keyboard and screen readers reach it as one. */
export function ImportButton({
  label,
  onFiles,
  disabled,
  variant = 'primary',
  className = '',
  accept = ACCEPT,
  multiple = true,
  testId = 'import-input',
}: ImportButtonProps) {
  // Positioned, or the hidden input inside takes the focus without being scrolled into view.
  return (
    <label
      className={buttonClasses(
        variant,
        `relative cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 ${className}`,
      )}
    >
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        data-testid={testId}
        className="sr-only"
        onChange={(event) => {
          // A file input always has a FileList; null is for other input types.
          const files = [...event.currentTarget.files!];
          // Cleared, so choosing the same file again still fires a change.
          event.currentTarget.value = '';
          onFiles(files);
        }}
      />
      <Icon name="upload" />
      <span>{label}</span>
    </label>
  );
}
