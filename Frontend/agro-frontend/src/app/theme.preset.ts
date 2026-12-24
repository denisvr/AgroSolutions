import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

// O PrimeNG usa as cores do styles.scss. Elas já mudam com o tema, então os dois esquemas são iguais.
const content = { background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--text)' };

const scheme = {
  primary: {
    color: 'var(--primary)',
    contrastColor: 'var(--on-primary)',
    hoverColor: 'var(--primary)',
    activeColor: 'var(--primary)',
  },
  highlight: {
    background: 'var(--sunken)',
    focusBackground: 'var(--sunken)',
    color: 'var(--text)',
    focusColor: 'var(--text)',
  },
  formField: {
    background: 'var(--surface)',
    borderColor: 'var(--line)',
    hoverBorderColor: 'var(--primary)',
    color: 'var(--text)',
    placeholderColor: 'var(--muted)',
    iconColor: 'var(--muted)',
  },
  text: {
    color: 'var(--text)',
    hoverColor: 'var(--text)',
    mutedColor: 'var(--muted)',
    hoverMutedColor: 'var(--text)',
  },
  content: { ...content, hoverBackground: 'var(--sunken)', hoverColor: 'var(--text)' },
  overlay: { select: content, popover: content, modal: content },
  list: { option: { focusBackground: 'var(--sunken)' } },
  navigation: { item: { focusBackground: 'var(--sunken)', activeBackground: 'var(--sunken)' } },
};

export const AgroPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#eef7f1',
      100: '#d6ecdd',
      200: '#afd9be',
      300: '#7fc79b',
      400: '#4ea773',
      500: '#2f8657',
      600: '#236c46',
      700: '#1c5a3c',
      800: '#184831',
      900: '#143a2a',
      950: '#0a2118',
    },
    formField: { borderRadius: '8px' },
    content: { borderRadius: '10px' },
    colorScheme: { light: scheme, dark: scheme },
  },
});
