import { SymbolView } from 'expo-symbols';

const ICONS = {
  meeting: { ios: 'person.2.fill', android: 'groups' },
  briefing: { ios: 'megaphone.fill', android: 'campaign' },
  evaluasi: { ios: 'checklist', android: 'fact_check' },
  search: { ios: 'magnifyingglass', android: 'search' },
  settings: { ios: 'gearshape', android: 'settings' },
  close: { ios: 'xmark', android: 'close' },
  play: { ios: 'play.fill', android: 'play_arrow' },
  pause: { ios: 'pause.fill', android: 'pause' },
  mic: { ios: 'mic.fill', android: 'mic' },
  check: { ios: 'checkmark', android: 'check' },
  edit: { ios: 'square.and.pencil', android: 'edit' },
  trash: { ios: 'trash', android: 'delete' },
  share: { ios: 'square.and.arrow.up', android: 'share' },
  copy: { ios: 'doc.on.doc', android: 'content_copy' },
  plus: { ios: 'plus', android: 'add' },
  alert: { ios: 'exclamationmark.triangle.fill', android: 'warning' },
  info: { ios: 'info.circle.fill', android: 'info' },
  phone: { ios: 'iphone', android: 'smartphone' },
  server: { ios: 'sparkles', android: 'auto_awesome' },
  wave: { ios: 'waveform', android: 'graphic_eq' },
  people: { ios: 'person.2', android: 'group' },
  pdf: { ios: 'arrow.down.doc', android: 'picture_as_pdf' },
  restore: { ios: 'arrow.counterclockwise', android: 'restore' },
  lock: { ios: 'lock.fill', android: 'lock' },
  book: { ios: 'book.fill', android: 'menu_book' },
  chevron: { ios: 'chevron.right', android: 'chevron_right' },
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, color, size = 20 }: { name: IconName; color: string; size?: number }) {
  const icon = ICONS[name];
  return (
    <SymbolView
      name={{ ...icon, web: icon.android }}
      tintColor={color}
      size={size}
      weight="semibold"
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
