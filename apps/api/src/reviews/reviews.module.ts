import { Module } from '@nestjs/common';
import {
  AdminReviewsController,
  CustomerReviewsController,
  ReviewsController,
} from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

@Module({
  controllers: [
    ReviewsController,
    CustomerReviewsController,
    AdminReviewsController,
  ],
  providers: [ReviewsService],
})
export class ReviewsModule {}
