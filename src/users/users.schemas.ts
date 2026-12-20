import { z } from 'zod';

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

export const registerUserSchema = z.object({
  email: emailSchema,
  password: z.string().min(8).max(4096),
  turnstileToken: z.string().trim().min(1),
});

export type RegisterUserDto = z.infer<typeof registerUserSchema>;

export const loginUserSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(4096),
});

export type LoginUserDto = z.infer<typeof loginUserSchema>;

export const confirmUserSchema = z.object({
  token: z.string().trim().min(1),
});

export type ConfirmUserDto = z.infer<typeof confirmUserSchema>;
