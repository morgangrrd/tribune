import { useEffect } from 'react';
import LegacyDocument from '../components/LegacyDocument.jsx';
import legacyDocument from './TribuneLegacy.txt?raw';
import { loadLegacyApp } from '../utils/loadLegacyApp.js';
import '../styles/global.css';
import '../styles/theme.css';

const legacyBody = legacyDocument.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || '';

export default function TribunePage() {
  useEffect(() => {
    loadLegacyApp().catch((error) => console.error('Échec du chargement de Tribune.', error));
  }, []);

  return <LegacyDocument markup={legacyBody} />;
}