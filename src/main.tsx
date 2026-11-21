import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import { FirebaseAuthProvider } from './contexts/FirebaseAuthContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <FirebaseAuthProvider>
        <App />
      </FirebaseAuthProvider>
    </ThemeProvider>
  </ErrorBoundary>
);
