import { Controller, Get } from '@nestjs/common';

import { EnvService } from '../config/env.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly env: EnvService) {}

  @Get()
  check(): { ok: true; driver: 'prisma' | 'mongoose'; env: string } {
    return {
      ok: true,
      driver: this.env.get('DB_DRIVER'),
      env: this.env.get('NODE_ENV'),
    };
  }
}
