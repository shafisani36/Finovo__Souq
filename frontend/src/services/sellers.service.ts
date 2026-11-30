import { apiClient } from '../api/client';
import { endpoints } from '../api/endpoints';
import type { FollowedSeller, Paginated, SellerReviews } from '../types';

export const sellersService = {
  reviews(sellerId: string, page = 1): Promise<SellerReviews> {
    return apiClient.get<SellerReviews>(endpoints.sellers.reviews(sellerId), { params: { page }, skipAuth: true });
  },
  setFollowing(sellerId: string, follow: boolean): Promise<{ following: boolean; followers: number }> {
    const path = endpoints.sellers.follow(sellerId);
    return follow ? apiClient.post(path) : apiClient.delete(path);
  },
  following(page = 1): Promise<Paginated<FollowedSeller>> {
    return apiClient.get<Paginated<FollowedSeller>>(endpoints.users.following, { params: { page } });
  },
  /** Team only: removes a review from the seller's page */
  removeReview(reviewId: string): Promise<void> {
    return apiClient.delete<void>(endpoints.admin.review(reviewId));
  },
};
