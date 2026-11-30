import { apiClient } from '../api/client';
import { endpoints } from '../api/endpoints';
import type { CityCount, Listing, ListingAvailability, ListingDraftPayload, ListingReport, ListingSearchParams, ListingStatus, Paginated, PriceInsight, ReportReason, SellerProfile } from '../types';

export const listingsService = {
  search(params: ListingSearchParams, signal?: AbortSignal): Promise<Paginated<Listing>> {
    return apiClient.get<Paginated<Listing>>(endpoints.listings.search, { params: { ...params }, signal, skipAuth: true });
  },

  /** Sent with the session when there is one, so the page knows whether the viewer follows the seller */
  sellerProfile(sellerId: string): Promise<SellerProfile> {
    return apiClient.get<SellerProfile>(endpoints.sellers.profile(sellerId));
  },
  /** Live ads in the order of the ids; ads that are gone are left out. Does not count as views */
  byIds(ids: string[]): Promise<Listing[]> {
    if (!ids.length) return Promise.resolve([]);
    return apiClient.get<Listing[]>(endpoints.listings.byIds, { params: { ids: ids.join(',') }, skipAuth: true });
  },
  priceInsight(id: string): Promise<PriceInsight | null> {
    return apiClient.get<PriceInsight | null>(endpoints.listings.priceInsight(id), { skipAuth: true });
  },
  /** Live ads per city, optionally in one category */
  cities(category?: string): Promise<CityCount[]> {
    return apiClient.get<CityCount[]>(endpoints.listings.cities, { params: { category }, skipAuth: true });
  },

  getById(id: string): Promise<Listing> {
    return apiClient.get<Listing>(endpoints.listings.byId(id));
  },

  mine(params: { status?: string; page?: number } = {}): Promise<Paginated<Listing>> {
    return apiClient.get<Paginated<Listing>>(endpoints.listings.mine, { params });
  },

  /** How many of my ads are in each status, and their views added up */
  mineSummary(): Promise<{ byStatus: Partial<Record<ListingStatus, number>>; views: number }> {
    return apiClient.get<{ byStatus: Partial<Record<ListingStatus, number>>; views: number }>(endpoints.listings.mineSummary);
  },

  createDraft(payload: ListingDraftPayload): Promise<Listing> {
    return apiClient.post<Listing>(endpoints.listings.create, payload);
  },

  update(id: string, payload: Partial<ListingDraftPayload>): Promise<Listing> {
    return apiClient.patch<Listing>(endpoints.listings.byId(id), payload);
  },

  uploadPhotos(id: string, files: File[]): Promise<Listing> {
    const formData = new FormData();
    files.forEach((file) => formData.append('photos', file));
    return apiClient.post<Listing>(endpoints.listings.photos(id), formData, { timeoutMs: 60000 });
  },

  deletePhoto(id: string, photoId: string): Promise<Listing> {
    return apiClient.delete<Listing>(endpoints.listings.photo(id, photoId));
  },

  /** Saves the photo order; the first photo becomes the cover */
  reorderPhotos(id: string, photoIds: string[]): Promise<Listing> {
    return apiClient.patch<Listing>(endpoints.listings.photoOrder(id), { photoIds });
  },

  submit(id: string): Promise<Listing> {
    return apiClient.post<Listing>(endpoints.listings.submit(id));
  },

  renew(id: string): Promise<Listing> {
    return apiClient.post<Listing>(endpoints.listings.renew(id));
  },

  similar(id: string): Promise<Listing[]> {
    return apiClient.get<Listing[]>(endpoints.listings.similar(id), { skipAuth: true });
  },

  withdraw(id: string): Promise<Listing> {
    return apiClient.post<Listing>(endpoints.listings.withdraw(id));
  },

  setAvailability(id: string, availability: ListingAvailability): Promise<Listing> {
    return apiClient.patch<Listing>(endpoints.listings.availability(id), { availability });
  },

  report(id: string, reason: ReportReason, details: string): Promise<ListingReport> {
    return apiClient.post<ListingReport>(endpoints.listings.reports(id), { reason, details });
  },
};
