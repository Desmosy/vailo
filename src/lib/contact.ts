/**
 * Where people write to us: questions, data requests, problems.
 * EXPO_PUBLIC_CONTACT_EMAIL overrides it, for example on a test site.
 */
export const CONTACT_EMAIL = process.env.EXPO_PUBLIC_CONTACT_EMAIL || 'support@synoh.app';

export const contactUrl = (subject?: string) =>
  `mailto:${CONTACT_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
