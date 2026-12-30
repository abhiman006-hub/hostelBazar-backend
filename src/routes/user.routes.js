import { Router } from 'express';
import { getProfile, updateProfile } from '../controllers/user.controller.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { uploadSingleImage } from '../middlewares/upload.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { updateProfileSchema } from '../validators/user.validator.js';

const router = Router();

router.use(requireAuth);

router.get('/profile', getProfile);
router.patch(
  '/profile',
  uploadSingleImage.single('avatar'),
  validate(updateProfileSchema),
  updateProfile
);

export default router;
