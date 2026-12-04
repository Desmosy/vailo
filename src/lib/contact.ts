/**
 * Where people write to us: questions, data requests, problems.
 * Placeholder until the domain is chosen. Set EXPO_PUBLIC_CONTACT_EMAIL for production.
 */
export const CONTACT_EMAIL = process.env.EXPO_PUBLIC_CONTACT_EMAIL || 'hello@vailo.app';

export const contactUrl = (subject?: string) =>
  `mailto:${CONTACT_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
