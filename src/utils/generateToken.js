import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AUTH_COOKIE_NAME } from './constants.js';

const parseDurationToMs = (duration) => {
  if (typeof duration === 'number') return duration;
  const match = String(duration).trim().match(/^(\d+)([smhd])$/i);
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * multipliers[unit];
};

export const generateToken = (userId) => {
  return jwt.sign({ sub: userId.toString() }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });
};

export const getCookieOptions = () => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: env.COOKIE_SAME_SITE,
  maxAge: parseDurationToMs(env.JWT_EXPIRES_IN),
  path: '/',
});

export const setAuthCookie = (res, userId) => {
  const token = generateToken(userId);
  res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());
  return token;
};

export const clearAuthCookie = (res) => {
  const { maxAge: _maxAge, ...clearOpts } = getCookieOptions();
  res.clearCookie(AUTH_COOKIE_NAME, clearOpts);
};
