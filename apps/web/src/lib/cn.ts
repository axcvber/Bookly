import { createCn } from 'cn/config';

/**
 * Joins class names; later ones win over earlier ones. It has to know the names
 * from tokens.css: without them it takes text-body-md for a colour and drops it
 * next to text-primary.
 */
export const cn = createCn({
  extend: {
    theme: {
      text: [
        'display-lg',
        'display-lg-mobile',
        'headline-lg',
        'headline-md',
        'title-md',
        'body-md',
        'body-strong',
        'label-lg',
        'label-md',
      ],
      radius: ['tile', 'button', 'panel'],
      spacing: [
        'gutter-xs',
        'gutter-sm',
        'gutter-md',
        'gutter-lg',
        'panel-pad',
        'panel-gap',
        'section',
        'page-margin',
        'control-height',
      ],
      shadow: ['floating'],
    },
  },
});

/**
 * Keyboard focus, the same everywhere. An outline also shows in high-contrast
 * mode. Do not add outline-none next to it: Tailwind then hides this one too.
 */
export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
