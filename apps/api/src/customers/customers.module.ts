import { Module } from '@nestjs/common';
import { CustomerSearchController } from './customer-search.controller.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';

@Module({
  controllers: [CustomerSearchController, CustomersController],
  providers: [CustomersService],
})
export class CustomersModule {}
