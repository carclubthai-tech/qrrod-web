import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {registerQrrServiceWorker} from './lib/notifications';

registerQrrServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
