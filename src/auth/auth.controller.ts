import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  conflictExample,
  LOGIN_RESPONSE_EXAMPLE,
  LOGOUT_ALL_RESPONSE_EXAMPLE,
  LOGOUT_RESPONSE_EXAMPLE,
  REFRESH_RESPONSE_EXAMPLE,
  REGISTER_RESPONSE_EXAMPLE,
  TOO_MANY_REQUESTS_EXAMPLE,
  UNAUTHORIZED_EXAMPLE,
  unauthorizedExample,
  VALIDATION_ERROR_EXAMPLE,
} from '../docs/api-examples';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';
import { CurrentUser } from './decorators/current-user.decorator';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

@ApiTags('Auth')
@Controller('auth')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiOperation({
    summary: 'Register a new user',
    description: 'Creates a user with a bcrypt-hashed password and returns a signed access token.',
  })
  @ApiBody({
    type: RegisterDto,
    examples: {
      default: {
        value: {
          fullName: 'Jane Doe',
          email: 'jane.doe@example.com',
          password: 'ExamplePass123!',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'User created; an access token is returned. No refresh token is issued.',
    content: { 'application/json': { example: REGISTER_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Request body failed validation.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Email is already registered.',
    content: {
      'application/json': {
        example: conflictExample('Email is already registered'),
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Auth rate limit exceeded: 10 requests per 60 seconds.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @ApiOperation({
    summary: 'Log in',
    description: 'Verifies credentials and returns access and refresh tokens.',
  })
  @ApiBody({
    type: LoginDto,
    examples: {
      default: {
        value: { email: 'jane.doe@example.com', password: 'ExamplePass123!' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Credentials accepted; tokens and the safe user profile are returned.',
    content: { 'application/json': { example: LOGIN_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Request body failed validation.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid email or password.',
    content: {
      'application/json': {
        example: unauthorizedExample('Invalid email or password'),
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Auth rate limit exceeded: 10 requests per 60 seconds.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @ApiOperation({
    summary: 'Refresh tokens',
    description: 'Rotates the refresh session and returns a new access and refresh token pair.',
  })
  @ApiBody({
    type: RefreshDto,
    examples: { default: { value: { refreshToken: 'refresh-token' } } },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Tokens rotated successfully.',
    content: { 'application/json': { example: REFRESH_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Request body failed validation.',
    content: { 'application/json': { example: VALIDATION_ERROR_EXAMPLE } },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid refresh token: unknown, expired, revoked, or mismatched session.',
    content: {
      'application/json': {
        example: unauthorizedExample('Invalid refresh token'),
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Auth rate limit exceeded: 10 requests per 60 seconds.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto);
  }

  @ApiOperation({
    summary: 'Log out of the current session',
    description: 'Revokes the refresh session referenced by the access token, if present.',
  })
  @ApiBearerAuth()
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Logout acknowledged.',
    content: { 'application/json': { example: LOGOUT_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Missing, invalid, or expired access token.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Auth rate limit exceeded: 10 requests per 60 seconds.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  logout(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logout(user.id, user.sid);
  }

  @ApiOperation({
    summary: 'Log out of all sessions',
    description: 'Revokes every active refresh session for the authenticated user.',
  })
  @ApiBearerAuth()
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'All active sessions revoked.',
    content: { 'application/json': { example: LOGOUT_ALL_RESPONSE_EXAMPLE } },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Missing, invalid, or expired access token.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Auth rate limit exceeded: 10 requests per 60 seconds.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  logoutAll(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logoutAll(user.id);
  }
}
