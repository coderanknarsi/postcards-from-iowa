import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './GameApp';
import './posthog';
import { hydrateNativeProgress } from './progress';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import './appStyles.css';
import './chapters.css';
import './boost.css';
import './submit.css';
import './ranks.css';
import './sponsors.css';

void hydrateNativeProgress().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
