import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import { App } from './App';
import { lang } from './i18n';

document.documentElement.lang = lang;
registerSW({ immediate: true });
render(<App />, document.getElementById('app')!);
