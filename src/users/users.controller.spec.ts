import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller.js';
import { loginUserSchema, registerUserSchema } from './users.schemas.js';
import { UsersService, type UserResponse } from './users.service.js';

describe('UsersController', () => {
  let controller: UsersController;
  const mockUsersService = {
    register: vi.fn(),
    login: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: mockUsersService }],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('registers a user via POST body', async () => {
    const createdUser: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    mockUsersService.register.mockResolvedValue(createdUser);

    await expect(
      controller.register({ email: 'alice@example.com', password: 'password123' }),
    ).resolves.toEqual(createdUser);
    expect(mockUsersService.register).toHaveBeenCalledWith({
      email: 'alice@example.com',
      password: 'password123',
    });
  });

  it('signs in a user via POST body', async () => {
    const user: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    mockUsersService.login.mockResolvedValue(user);

    await expect(
      controller.login({ email: 'alice@example.com', password: 'password123' }),
    ).resolves.toEqual(user);
    expect(mockUsersService.login).toHaveBeenCalledWith({
      email: 'alice@example.com',
      password: 'password123',
    });
  });
});

describe('users schemas', () => {
  it('registerUserSchema normalizes email and accepts valid credentials', () => {
    const result = registerUserSchema.safeParse({
      email: '  Alice@Example.COM  ',
      password: 'password123',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('alice@example.com');
    }
  });

  it('registerUserSchema rejects invalid email and short password', () => {
    const result = registerUserSchema.safeParse({
      email: 'not-an-email',
      password: '123',
    });

    expect(result.success).toBe(false);
  });

  it('loginUserSchema normalizes email and rejects empty password', () => {
    expect(
      loginUserSchema.safeParse({ email: '  Alice@Example.com ', password: 'x' }).success,
    ).toBe(true);
    expect(
      loginUserSchema.safeParse({ email: 'alice@example.com', password: '' }).success,
    ).toBe(false);
  });
});
