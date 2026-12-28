'use client';
// MKT-1 — once per page load: how did this reader get here? (app/lib/arrivalStore.js). It draws nothing.
import { useEffect } from 'react';
import { noteArrival } from '../lib/arrivalStore';

export default function ArrivalWatch() {
  useEffect(() => {
    // a page the browser is only preparing isn't a visit yet
    if (document.visibilityState !== 'hidden') { noteArrival(); return undefined; }
    const seen = () => { if (document.visibilityState !== 'hidden') noteArrival(); };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);
  return null;
}
