import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ContactService } from './contact.service';
import { CreateContactMessageDto } from './dto/contact.dto';

@ApiTags('Contact')
@Controller('contact')
export class ContactController {
  constructor(private contactService: ContactService) {}

  @Get('info')
  @ApiOperation({ summary: 'Public platform contact details loaded from database settings' })
  getInfo() {
    return this.contactService.getPublicContactInfo();
  }

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Submit a public contact inquiry (persisted in DB & alerts admins)' })
  submit(@Body() dto: CreateContactMessageDto) {
    return this.contactService.submitMessage(dto);
  }
}
