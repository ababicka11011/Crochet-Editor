import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { layoutWorker } from './layout/engines/workerLayoutEngine';
import './ui/styles.css';

// Wczytanie modułów workera równolegle z pierwszym renderem
layoutWorker.warmUp();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
