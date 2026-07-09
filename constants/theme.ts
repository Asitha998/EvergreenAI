import { Platform } from 'react-native';

const tintColorLight = '#10B981';
const tintColorDark = '#10B981';

export const Colors = {
  light: {
    text: '#1C2E24',
    background: '#FFFFFF',
    card: '#F4FAF6',
    tint: tintColorLight,
    icon: '#6B8073',
    tabIconDefault: '#94A3B8',
    tabIconSelected: tintColorLight,
    primary: '#10B981',
    secondary: '#86EFAC',
    warning: '#F59E0B',
    danger: '#EF4444',
  },
  dark: {
    text: '#1C2E24',
    background: '#F9FBF9',
    card: '#EBF4EE',
    tint: tintColorDark,
    icon: '#6B8073',
    tabIconDefault: '#94A3B8',
    tabIconSelected: tintColorDark,
    primary: '#10B981',
    secondary: '#86EFAC',
    warning: '#F59E0B',
    danger: '#EF4444',
  },
};

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded: "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});
