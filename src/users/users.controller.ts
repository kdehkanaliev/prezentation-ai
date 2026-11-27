import { Controller, Get, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SAFE_USER_EXAMPLE, TOO_MANY_REQUESTS_EXAMPLE, UNAUTHORIZED_EXAMPLE } from '../docs/api-examples';
import { SafeUser } from './users.types';
import { UsersService } from './users.service';

@ApiTags('Users')
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiOperation({
    summary: 'Get the current user profile',
    description: 'Returns the authenticated user without the password hash or session identifier.',
  })
  @ApiBearerAuth()
  @ApiResponse({
    status: 200,
    description: 'Safe user profile.',
    content: { 'application/json': { example: SAFE_USER_EXAMPLE } },
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid, or expired access token, or the user no longer exists.',
    content: { 'application/json': { example: UNAUTHORIZED_EXAMPLE } },
  })
  @ApiResponse({
    status: 429,
    description: 'Global rate limit exceeded.',
    content: { 'application/json': { example: TOO_MANY_REQUESTS_EXAMPLE } },
  })
  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser): Promise<SafeUser> {
    const profile = await this.usersService.findById(user.id);

    if (!profile) {
      throw new UnauthorizedException('Unauthorized');
    }

    return profile;
  }
}
