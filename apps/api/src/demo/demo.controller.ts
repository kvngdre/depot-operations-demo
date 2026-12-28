import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/access.decorators';
import { ApiEnv } from '../config/env';
import { nextReset } from './reset-schedule';

export class DemoResponse {
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null when resets are not scheduled',
  })
  nextResetAt!: Date | null;
}

@ApiTags('demo')
@Controller('demo')
export class DemoController {
  constructor(private readonly env: ApiEnv) {}

  @Get()
  @Public()
  @ApiOkResponse({ type: DemoResponse })
  about(): DemoResponse {
    const hours = this.env.RESET_EVERY_HOURS;
    return { nextResetAt: hours ? nextReset(new Date(), hours) : null };
  }
}
