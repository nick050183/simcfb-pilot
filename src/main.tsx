import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/barlow-condensed/700.css';
import './styles.css';
import { App } from './App';
import { fullscreenOnFirstTap, registerServiceWorker } from './ui/Install';
import { startStats } from './ui/stats';

registerServiceWorker();
fullscreenOnFirstTap();

createRoot(document.getElementById('root')!).render(<App />);
startStats();
