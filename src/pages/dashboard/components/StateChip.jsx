import {
  getDocStatusMeta,
  getRequestStatusMeta,
  getSessionStateMeta,
  getToneStyle,
} from '../../../constants/status';
import { useDarkMode } from '../../../hooks/useDarkMode';

/**
 * Renders a colored status chip using human-readable labels (never raw status codes).
 */
export default function StateChip({ value, kind, isDark: isDarkProp }) {
  const detectedDark = useDarkMode();
  const isDark = typeof isDarkProp === 'boolean' ? isDarkProp : detectedDark;
  const chipKind = kind || 'session';

  let meta;
  if (chipKind === 'request') {
    meta = getRequestStatusMeta(value);
  } else if (chipKind === 'doc') {
    meta = getDocStatusMeta(value);
  } else {
    meta = getSessionStateMeta(value);
  }

  const tone = getToneStyle(meta.tone);
  const background = isDark ? tone.bgDark : tone.bgLight;
  const color = isDark ? tone.textDark : tone.textLight;
  const borderColor = isDark ? tone.borderDark : tone.borderLight;

  return (
    <span
      className="live-state-chip"
      style={{
        backgroundColor: background,
        color: color,
        borderColor: borderColor,
      }}
    >
      <span
        className="live-state-chip-dot"
        style={{ backgroundColor: tone.dot }}
        aria-hidden="true"
      />
      <span>{meta.label}</span>
    </span>
  );
}
