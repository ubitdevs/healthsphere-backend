import { Global, Module } from '@nestjs/common';
import { PlatformService } from './platform.service';
import { GeocodingService } from '../common/services/geocoding.service';

@Global()
@Module({
  providers: [PlatformService, GeocodingService],
  exports: [PlatformService, GeocodingService],
})
export class PlatformModule {}
