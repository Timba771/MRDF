import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import { App } from './app';
import { StudyApp } from './study/study-app';
import './styles.css';
import './study/study.css';

const study = new URLSearchParams(location.search).get('view') === 'study';
createRoot(document.getElementById('root')!).render(study ? <StudyApp /> : <App />);
