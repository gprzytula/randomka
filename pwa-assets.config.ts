import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

const BG = '#FFE3E0';

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, favicons: [] },
    maskable: { ...minimal2023Preset.maskable, padding: 0.1, resizeOptions: { background: BG } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { ...minimal2023Preset.apple.resizeOptions, background: BG } },
  },
  images: ['public/icon.svg'],
});
