import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RefreshDto {
  @ApiProperty({
    description: 'Refresh token returned by login or the previous refresh call.',
    example: 'refresh-token',
  })
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}
