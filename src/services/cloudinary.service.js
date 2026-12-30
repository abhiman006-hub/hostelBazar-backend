import { cloudinary } from '../config/cloudinary.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ApiError } from '../utils/ApiError.js';

const ensureCloudinaryConfigured = () => {
  if (!env.isCloudinaryConfigured) {
    throw ApiError.serviceUnavailable(
      'Image upload service is not configured. Please set valid Cloudinary credentials in server/.env.',
      'CLOUDINARY_NOT_CONFIGURED',
      'cloudinary.service'
    );
  }
};

/**
 * Upload an image buffer to Cloudinary using upload_stream.
 * @param {Buffer} buffer
 * @param {object} [options]
 * @param {string} [options.folder='hostelbazaar/products']
 * @returns {Promise<{url: string, publicId: string}>}
 */
export const uploadImageBuffer = (buffer, options = {}) => {
  ensureCloudinaryConfigured();

  const { folder = 'hostelbazaar/products', transformation } = options;

  return new Promise((resolve, reject) => {
    const uploadOptions = {
      folder,
      resource_type: 'image',
      allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
      transformation: transformation || [
        { width: 1200, height: 1200, crop: 'limit' },
        { quality: 'auto:good', fetch_format: 'auto' },
      ],
    };

    const stream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
      if (error || !result) {
        logger.error({ err: error, folder }, 'Cloudinary upload failed');
        return reject(
          new ApiError(
            502,
            'Failed to upload image. Please try again with a valid JPEG, PNG, or WebP file.',
            'CLOUDINARY_UPLOAD_ERROR',
            [],
            'cloudinary.service.uploadImageBuffer'
          )
        );
      }

      return resolve({
        url: result.secure_url,
        publicId: result.public_id,
      });
    });

    stream.end(buffer);
  });
};

/**
 * Safely delete an image from Cloudinary by its public ID.
 * Never throws so cleanup failures don't mask primary errors.
 * @param {string} publicId
 */
export const deleteImageByPublicId = async (publicId) => {
  if (!publicId || !env.isCloudinaryConfigured) return false;

  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });
    return result?.result === 'ok' || result?.result === 'not found';
  } catch (err) {
    logger.warn({ err, publicId }, 'Failed to delete Cloudinary image');
    return false;
  }
};
