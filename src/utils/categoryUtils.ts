import defaultProductGarmentImg from '../assets/images/default_product_garment_1796726677329.jpg';
import { CategoryOption, ClothingItem, StoreCategory } from '../types';

export const DEFAULT_PRODUCT_IMAGE = defaultProductGarmentImg;

export const DEFAULT_CLOTHING_CATEGORIES: CategoryOption[] = [
  { slug: 'robes', label: 'Robes', isDefault: true },
  { slug: 'hauts', label: 'Hauts & Chemisiers', isDefault: true },
  { slug: 'ensembles', label: 'Ensembles', isDefault: true },
  { slug: 'pantalons', label: 'Pantalons', isDefault: true },
  { slug: 'combinaisons', label: 'Combinaisons', isDefault: true },
  { slug: 'accessoires', label: 'Accessoires', isDefault: true },
];

/**
 * Normalizes a category label into a stable ASCII lowercase slug for deduplication & filtering.
 */
export const normalizeCategorySlug = (raw: string): string => {
  return raw
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
};

/**
 * Formats a clean uppercase 3-letter ASCII prefix for generated SKUs.
 */
export const buildCategorySkuPrefix = (category: string): string => {
  const cleaned = (category || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  return (cleaned.slice(0, 3) || 'ART').padEnd(3, 'X').slice(0, 3);
};

/**
 * Checks whether an image URL refers to the generic built-in placeholder image.
 */
export const isDefaultProductImage = (url?: string | null): boolean => {
  if (!url || !url.trim()) return true;
  return url === DEFAULT_PRODUCT_IMAGE || url.includes('default_product_garment');
};

/**
 * Resolves a clothing item's image URL, always mapping empty/legacy placeholder refs
 * to the current bundled generic studio product image.
 */
export const resolveProductImage = (url?: string | null): string => {
  if (isDefaultProductImage(url)) {
    return DEFAULT_PRODUCT_IMAGE;
  }
  return url!.trim();
};

/**
 * Resolves a human-readable category label from a slug or raw category value.
 */
export const formatCategoryLabel = (
  slugOrLabel: string,
  categories?: CategoryOption[]
): string => {
  if (!slugOrLabel) return 'Autre';
  const normalized = normalizeCategorySlug(slugOrLabel);
  const pool = categories && categories.length > 0 ? categories : DEFAULT_CLOTHING_CATEGORIES;
  const match =
    pool.find((c) => c.slug === slugOrLabel || c.slug === normalized) ||
    DEFAULT_CLOTHING_CATEGORIES.find((c) => c.slug === normalized);
  if (match) return match.label;

  const clean = slugOrLabel.trim().replace(/[_-]+/g, ' ');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
};

/**
 * Merges default categories, persisted boutique custom categories, and any existing
 * categories found on clothing items without duplicates.
 */
export const mergeBoutiqueCategories = (
  customCategories: StoreCategory[],
  clothes: ClothingItem[]
): CategoryOption[] => {
  const bySlug = new Map<string, CategoryOption>();

  for (const def of DEFAULT_CLOTHING_CATEGORIES) {
    bySlug.set(def.slug, def);
  }

  const sortedCustom = [...customCategories].sort((a, b) =>
    a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' })
  );
  for (const cat of sortedCustom) {
    const slug = cat.slug || normalizeCategorySlug(cat.label);
    if (!slug) continue;
    if (!bySlug.has(slug)) {
      bySlug.set(slug, {
        slug,
        label: cat.label.trim() || formatCategoryLabel(slug),
        isDefault: false,
      });
    }
  }

  for (const item of clothes) {
    const raw = (item.category || '').trim();
    if (!raw) continue;
    const slug = normalizeCategorySlug(raw);
    if (!slug || bySlug.has(slug)) continue;
    bySlug.set(slug, {
      slug,
      label: formatCategoryLabel(raw),
      isDefault: false,
    });
  }

  return Array.from(bySlug.values());
};

/**
 * Returns true if the article has an explicitly defined cost price (including 0).
 */
export const hasCostPrice = (costPrice: number | null | undefined): costPrice is number => {
  return typeof costPrice === 'number' && Number.isFinite(costPrice) && costPrice >= 0;
};
