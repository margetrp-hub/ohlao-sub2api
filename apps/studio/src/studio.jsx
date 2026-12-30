// Image Agent Studio standalone browser entrypoint
import React from 'react';
import { createRoot } from 'react-dom/client';
import { StudioApp } from './StudioApp.jsx';
import { StudioErrorBoundary } from './studio/components/StudioErrorBoundary.jsx';
import { clearCurrentSessionCache } from './studio/runtime/studioShared.js';

createRoot(document.getElementById('studio-root')).render(
  <StudioErrorBoundary scope="root" onClearCache={clearCurrentSessionCache}>
    <StudioApp />
  </StudioErrorBoundary>
);
