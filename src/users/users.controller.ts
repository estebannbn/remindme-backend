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
    constructor(private readonly usersService: UsersService) { }

    @Post()
    register(@Body({ schema: registerUserSchema }) body: RegisterUserDto): Promise<UserResponse> {
        return this.usersService.register(body);
    }

    @Post('login')
    @HttpCode(200)
    login(@Body({ schema: loginUserSchema }) body: LoginUserDto): Promise<UserResponse> {
        return this.usersService.login(body);
    }
}
