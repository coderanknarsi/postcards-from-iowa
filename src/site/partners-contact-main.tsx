import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import './site.css';
import { PartnerContactPage } from './PartnerContactPage';

createRoot(document.getElementById('partners-contact-root')!).render(
  <StrictMode>
    <PartnerContactPage />
  </StrictMode>,
);
