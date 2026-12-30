import path from 'node:path';
import multer from 'multer';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_SIZE_BYTES,
} from '../utils/constants.js';
import { ApiError } from '../utils/ApiError.js';

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const storage = multer.memoryStorage();

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const isMimeAllowed = ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype);
  const isExtAllowed = !ext || ALLOWED_EXTENSIONS.has(ext);

  if (!isMimeAllowed || !isExtAllowed) {
    return cb(
      ApiError.badRequest(
        'Only JPEG, PNG, and WebP images are allowed.',
        'INVALID_IMAGE_TYPE',
        [{ field: 'image', message: 'Upload a valid JPEG, PNG, or WebP image.' }],
        'upload.middleware'
      )
    );
  }

  return cb(null, true);
};

export const uploadSingleImage = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
});
