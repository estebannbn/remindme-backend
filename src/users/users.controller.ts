import { SignInService } from '@nestjs/authentication';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
    loginUserSchema,
    registerUserSchema,
    type LoginUserDto,
    type RegisterUserDto,
} from './users.schemas.js';
import { UsersService, type UserResponse } from './users.service.js';

@Controller('users')
export class UsersController {
    constructor(
        private readonly usersService: UsersService,
        private readonly signInService: SignInService,
    ) { }

    @Post()
    register(@Body({ schema: registerUserSchema }) body: RegisterUserDto): Promise<UserResponse> {
        return this.usersService.register(body);
    }

    @Post('login')
    @HttpCode(200)
    async login(@Body({ schema: loginUserSchema }) body: LoginUserDto): Promise<UserResponse> {
        const user = await this.usersService.login(body);
        await this.signInService.signIn(String(user.id), { method: 'password' });
        return user;
    }

    @Post('logout')
    @HttpCode(204)
    async logout(): Promise<void> {
        await this.signInService.signOut();
    }
}
