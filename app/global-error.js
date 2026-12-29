'use client';
// QUIZ-3 — a fault in the root layout itself. This replaces the whole document, so it draws its own <html> and
// <body>, and depends on nothing that may be what broke: no Providers, no tab bar, no stylesheet, no web font.
import BrokenPage from './components/BrokenPage';

export default function GlobalError() {
  return (
    <html lang="en">
      <head>
        <title>Calvary Scribblings</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </head>
      <body style={{ margin: 0, background: '#080610' }}><BrokenPage where="root" /></body>
    </html>
  );
}
