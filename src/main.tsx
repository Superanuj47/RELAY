import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { RelayProvider } from './context/RelayContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RelayProvider>
      <App />
    </RelayProvider>
  </StrictMode>
);
