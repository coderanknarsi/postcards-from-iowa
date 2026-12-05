import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import './site.css';
import { PublicWebsite } from './PublicWebsite';

createRoot(document.getElementById('site-root')!).render(
  <StrictMode>
    <PublicWebsite />
  </StrictMode>,
);
