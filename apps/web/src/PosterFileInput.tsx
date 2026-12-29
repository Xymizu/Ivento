import { useLanguage } from './i18n';

export function PosterFileInput({
  label,
  hint,
  posterUrl,
  onPick,
  disabled,
}: {
  label: string;
  hint: string;
  posterUrl?: string | null;
  onPick: (file: File | undefined) => void;
  disabled?: boolean;
}) {
  const { t } = useLanguage();
  const fileName = posterUrl ? posterUrl.split('/').pop() || posterUrl : '';
  return (
    <label className="file-picker">
      {label}
      <input
        className="file-picker-input"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={disabled}
        onChange={(e) => onPick(e.target.files?.[0])}
      />
      <span className="file-picker-row">
        <span className="file-picker-button">{t.chooseFile}</span>
        <span className="file-picker-name">{fileName || t.noFileChosen}</span>
      </span>
      <span className="field-hint">{hint}</span>
    </label>
  );
}
