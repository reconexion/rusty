import { createRoot } from 'react-dom/client';
import App from './App';
// Fuentes incluidas en la app: arranca rápido y funciona sin internet
import '@fontsource/fredoka/latin-400.css';
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/nunito/latin-500.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/comfortaa/latin-500.css';
import '@fontsource/comfortaa/latin-700.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-700.css';
import '@fontsource/orbitron/latin-500.css';
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import '@fontsource/fira-code/latin-400.css';
import '@fontsource/source-code-pro/latin-400.css';
import '@fontsource/space-mono/latin-400.css';
import '@fontsource/vt323/latin-400.css';
import './styles/base.css';

createRoot(document.getElementById('root')).render(<App />);
