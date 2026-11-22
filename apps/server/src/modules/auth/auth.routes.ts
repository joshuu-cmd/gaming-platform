import { Router } from 'express';
import * as controller from './auth.controller.js';
import { optionalAuth, rateLimit } from './auth.schema.js';

export const authRoutes = Router();

authRoutes.post('/register', rateLimit(5, 60 * 60 * 1000), controller.register);
authRoutes.post('/login', rateLimit(10, 15 * 60 * 1000), controller.login);
authRoutes.post('/logout', optionalAuth, controller.logout);
authRoutes.get('/me', optionalAuth, controller.me);
authRoutes.get('/users/search', optionalAuth, controller.findUser);
