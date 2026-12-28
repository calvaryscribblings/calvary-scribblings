'use client';
// MKT-1 — once a visit, for a signed-in reader: if they said yes to the newsletter and their address
// is confirmed, put it on the list (app/lib/newsletterAccount.js). It draws nothing.
import { useEffect } from 'react';
import { useAuth } from '../lib/AuthContext';
import { joinIfDue } from '../lib/newsletterAccount';

export default function NewsletterJoin() {
  const { user } = useAuth() || {};
  useEffect(() => { if (user) joinIfDue(user); }, [user]);
  return null;
}
