import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { setupListeners } from '@reduxjs/toolkit/query';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { createAppStore, persistPrefs } from './app/store';
import { loadPrefs } from './features/prefs/prefsSlice';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

const store = createAppStore({ prefs: loadPrefs() });
persistPrefs(store);
// Lets cached queries refetch when the connection comes back (refetchOnReconnect).
setupListeners(store.dispatch);

createRoot(root).render(
  <StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </Provider>
  </StrictMode>,
);
