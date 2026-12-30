import { User } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { USER_ROLES } from '../utils/constants.js';
import { clearAuthCookie, setAuthCookie } from '../utils/generateToken.js';

const formatUser = (user) => ({
  _id: user._id,
  fullName: user.fullName,
  email: user.email,
  avatar: user.avatar,
  role: user.role,
  isActive: user.isActive,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

export const registerUser = asyncHandler(async (req, res) => {
  const { fullName, email, password } = req.body;

  const existingUser = await User.findOne({ email }).select('_id');
  if (existingUser) {
    throw ApiError.conflict(
      'An account with this email address already exists.',
      'EMAIL_ALREADY_EXISTS',
      'auth.controller.registerUser'
    );
  }

  // Always force role=student on public registration to prevent privilege escalation
  const user = await User.create({
    fullName,
    email,
    password,
    role: USER_ROLES.STUDENT,
  });

  setAuthCookie(res, user._id);

  return ApiResponse.send(res, 201, 'Account created successfully. Welcome to HostelBazaar!', {
    user: formatUser(user),
  });
});

export const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+password');
  if (!user) {
    throw ApiError.unauthorized(
      'Invalid email or password.',
      'INVALID_CREDENTIALS',
      'auth.controller.loginUser'
    );
  }

  if (!user.isActive) {
    throw ApiError.forbidden(
      'Your account has been deactivated. Please contact the hostel administrator.',
      'ACCOUNT_INACTIVE',
      'auth.controller.loginUser'
    );
  }

  const isPasswordValid = await user.comparePassword(password);
  if (!isPasswordValid) {
    throw ApiError.unauthorized(
      'Invalid email or password.',
      'INVALID_CREDENTIALS',
      'auth.controller.loginUser'
    );
  }

  setAuthCookie(res, user._id);

  return ApiResponse.send(res, 200, 'Logged in successfully.', {
    user: formatUser(user),
  });
});

export const logoutUser = asyncHandler(async (_req, res) => {
  clearAuthCookie(res);
  return ApiResponse.send(res, 200, 'Logged out successfully.', null);
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  return ApiResponse.send(res, 200, 'Authenticated user fetched.', {
    user: formatUser(req.user),
  });
});
