export const PRODUCT_CATEGORIES = Object.freeze([
  'Electronics',
  'Books',
  'Notes',
  'Stationery',
  'Clothing',
  'Furniture',
  'Sports',
  'Accessories',
  'Daily Essentials',
  'Others',
]);

export const PRODUCT_STATUSES = Object.freeze({
  ACTIVE: 'active',
  PAUSED: 'paused',
  REMOVED: 'removed',
});

export const ORDER_STATUSES = Object.freeze({
  RESERVED: 'reserved',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

export const USER_ROLES = Object.freeze({
  STUDENT: 'student',
  ADMIN: 'admin',
});

export const AUTH_COOKIE_NAME = 'hostelbazaar_token';

export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const PAGINATION = Object.freeze({
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 12,
  MAX_LIMIT: 50,
});
