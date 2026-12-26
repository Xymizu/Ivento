import { Router } from 'express';
import { compare } from 'bcryptjs';
import { z } from 'zod';
import { signToken } from '../auth.js';
import { prisma } from '../db.js';
import { AppError, parse } from '../errors.js';
import { limiter } from '../rateLimit.js';

const router = Router();

const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

router.post('/auth/login', limiter(10), async (req, res) => {
  const body = parse(loginSchema, req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user || !(await compare(body.password, user.passwordHash))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau password salah');
  }
  res.json({ token: await signToken(user.id, user.role) });
});

export default router;
