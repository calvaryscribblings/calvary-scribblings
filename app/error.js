'use client';
// QUIZ-3 — a page that throws while it's drawn shows the house page, not Next's own "This page couldn't load".
// The root layout still stands around it. A fault in the layout, or in this page's tab bar, goes on to
// app/global-error.js.
import BrokenPage from './components/BrokenPage';
import TabBar, { TabLinks } from './components/TabBar';

export default function PageError() {
  return <BrokenPage where="page" links={<TabLinks />} bar={<TabBar />} />;
}
