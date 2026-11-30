import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../../config/database';
import { catchAsync } from '../../utils/catchAsync';
import { AppError } from '../../utils/AppError';
import { sendSuccess } from '../../utils/response';
import { authService } from '../../services/auth.service';

export const setupSuperAdmin = catchAsync(async (req: Request, res: Response) => {
  const { email, password, firstName, lastName, phone, secretKey } = req.body ?? {};

  if (!secretKey || !process.env.ADMIN_SETUP_KEY || secretKey !== process.env.ADMIN_SETUP_KEY) {
    throw new AppError('Unauthorized setup attempt', 401);
  }

  if (!email || !password || !firstName || !lastName || !phone) {
    throw new AppError('All fields are required', 400);
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  const existingSuper = await prisma.user.findFirst({
    where: { systemRole: 'SUPER_ADMIN' },
  });

  if (existingSuper) {
    throw new AppError('Super Admin already exists. Please use login.', 400);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const admin = await prisma.user.create({
    data: {
      email: normalizedEmail,
      passwordHash,
      firstName,
      lastName,
      phone,
      systemRole: 'SUPER_ADMIN',
      isVerified: true,
      wallet: { create: {} },
    },
  });

  return sendSuccess(res, { email: admin.email }, 'Super Admin created successfully', 201);
});

export const adminLogin = catchAsync(async (req: Request, res: Response) => {
  const { email, password } = req.body ?? {};

  if (!email || !password) {
    throw new AppError('Email and password are required', 400);
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError('Invalid admin credentials', 401);
  }

  if (user.systemRole !== 'SUPER_ADMIN' && user.systemRole !== 'ADMIN') {
    throw new AppError('Access denied. Admin privileges required.', 403);
  }

  const tokens = await authService.generateAuthTokens(user.id);

  return sendSuccess(
    res,
    {
      user: {
        id: user.id,
        email: user.email,
        role: user.systemRole,
        name: `${user.firstName} ${user.lastName}`,
      },
      tokens,
    },
    'Admin authenticated successfully',
  );
});

export const createSubAdmin = catchAsync(async (req: Request, res: Response) => {
  const { email, password, firstName, lastName, phone } = req.body ?? {};

  if (!email || !password || !firstName || !lastName || !phone) {
    throw new AppError('All fields are required', 400);
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  const exists = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (exists) throw new AppError('Email already registered', 400);

  const passwordHash = await bcrypt.hash(password, 12);

  const newAdmin = await prisma.user.create({
    data: {
      email: normalizedEmail,
      passwordHash,
      firstName,
      lastName,
      phone,
      systemRole: 'ADMIN',
      isVerified: true,
      wallet: { create: {} },
    },
  });

  return sendSuccess(res, { id: newAdmin.id }, 'New admin added successfully', 201);
});