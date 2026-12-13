import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { registerUpdates } from './lib/appUpdates';
import { applyTheme } from './lib/theme';
import { suppressContextMenus } from './lib/contextMenu';
import '@fontsource-variable/inter';
import './styles.css';

applyTheme();
suppressContextMenus();

registerUpdates();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
