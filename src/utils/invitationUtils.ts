import { ROLE_LABELS } from '../services/securityService';
import { UserRole } from '../types';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Generates a short, readable, unique invitation code suitable for WhatsApp (e.g. MF-7K4P9X).
 * Excludes ambiguous characters (0, O, 1, I, L).
 */
export const generateInvitationCode = (length = 6): string => {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let body = '';
  for (let i = 0; i < length; i++) {
    body += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `MF-${body}`;
};

/**
 * Normalizes a user-entered invitation code for Firestore lookup.
 * Strips invisible Unicode characters, WhatsApp formatting (*, _, ~, quotes),
 * converts Unicode dashes to ASCII '-', removes whitespace, uppercases,
 * and restores the hyphen in codes like 'MF7K4P9X' -> 'MF-7K4P9X'.
 */
export const normalizeInvitationCode = (raw: string): string => {
  const cleaned = (raw || '')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00A0]/g, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[^a-zA-Z0-9\-]/g, '')
    .toUpperCase();

  // Restore missing hyphen for standard MF + 6-char codes (e.g. MF7K4P9X -> MF-7K4P9X)
  if (/^MF[A-Z0-9]{6}$/.test(cleaned)) {
    return `MF-${cleaned.slice(2)}`;
  }
  return cleaned;
};

/**
 * Returns ordered candidate Firestore document IDs to check for a user-entered code
 * (handles forgotten 'MF-' prefix, missing hyphen, or legacy tokens).
 */
export const getInvitationCodeCandidates = (raw: string): string[] => {
  const candidates: string[] = [];
  const pushUnique = (val: string) => {
    const v = val.trim().toUpperCase();
    if (v && v.length >= 4 && v.length <= 128 && /^[A-Z0-9_\-\.]+$/.test(v) && !candidates.includes(v)) {
      candidates.push(v);
    }
  };

  const normalized = normalizeInvitationCode(raw);
  pushUnique(normalized);

  // If user pasted only the 6-char body without 'MF-' prefix (e.g. '7K4P9X')
  if (/^[A-Z0-9]{6}$/.test(normalized)) {
    pushUnique(`MF-${normalized}`);
  }
  // Also try raw stripped of whitespace (for legacy non-MF tokens that keep underscores/dots)
  const rawLegacy = (raw || '')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00A0]/g, '')
    .replace(/\s+/g, '')
    .toUpperCase();
  pushUnique(rawLegacy);
  // Also try without hyphen if normalized has MF-
  if (normalized.startsWith('MF-')) {
    pushUnique(normalized.replace(/-/g, ''));
  }

  return candidates;
};

/**
 * Normalizes a phone number into international WhatsApp digits (defaults to Senegal +221 for 9-digit local numbers).
 */
export const normalizeWhatsAppPhone = (raw: string): string => {
  const digits = (raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.length === 9 && (digits.startsWith('7') || digits.startsWith('3'))) {
    return `221${digits}`;
  }
  return digits;
};

/**
 * Validates that a phone number has enough digits for WhatsApp delivery.
 */
export const isValidWhatsAppPhone = (raw: string): boolean => {
  const digits = normalizeWhatsAppPhone(raw);
  return digits.length >= 8 && digits.length <= 15;
};

/**
 * Checks whether an invitation ISO expiration timestamp has passed.
 */
export const isInvitationExpired = (expiresAt?: string): boolean => {
  if (!expiresAt) return false;
  const ts = Date.parse(expiresAt);
  if (!Number.isFinite(ts)) return false;
  return Date.now() > ts;
};

/**
 * Builds the deep link URL containing the invitation code.
 */
export const buildInvitationLink = (code: string, origin?: string): string => {
  const baseOrigin =
    origin || (typeof window !== 'undefined' ? window.location.origin : '');
  const cleanCode = normalizeInvitationCode(code);
  return `${baseOrigin}?invite=${encodeURIComponent(cleanCode)}`;
};

/**
 * Builds a pre-filled WhatsApp wa.me link to send the invitation code to an employee.
 */
export const buildInvitationWhatsAppUrl = (params: {
  phone: string;
  name: string;
  storeName: string;
  role: UserRole;
  code: string;
  inviteLink?: string;
}): string => {
  const cleanPhone = normalizeWhatsAppPhone(params.phone);
  const roleLabel = ROLE_LABELS[params.role]?.label || params.role;
  const link = params.inviteLink || buildInvitationLink(params.code);

  const lines = [
    `Bonjour ${params.name.trim()},`,
    ``,
    `Vous êtes invité(e) à rejoindre l'équipe de *${params.storeName}* sur ModaFlow en tant que *${roleLabel}*.`,
    ``,
    `*Votre code d'invitation unique :*`,
    `${params.code}`,
    ``,
    `Pour rejoindre la boutique :`,
    `1. Ouvrez le lien : ${link}`,
    `2. Entrez le code ${params.code}, votre nom et votre numéro WhatsApp`,
    `3. Envoyez votre demande (aucune création de boutique nécessaire)`,
    ``,
    `Dès validation par le propriétaire, votre accès s'ouvrira automatiquement.`,
  ];

  const encodedText = encodeURIComponent(lines.join('\n'));
  return cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
};
