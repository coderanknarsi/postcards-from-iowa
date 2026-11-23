import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '../appStyles.css';
import '../chapters.css';
import '../boost.css';
import '../submit.css';
import '../ranks.css';
import '../sponsors.css';
import './admin.css';
import { AdminApp } from './AdminApp';
import '../posthog';

createRoot(document.getElementById('admin-root')!).render(
  <StrictMode>
    <AdminApp />
  </StrictMode>,
);
