import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LoadingState } from '../components/ui/LoadingState';
import { ToastProvider } from '../components/ui/ToastProvider';
import { AuthProvider } from '../features/auth/context/AuthContext';
import { GuestRoute } from '../features/auth/guards/GuestRoute';
import { DashboardRedirect, ProtectedRoute } from '../features/auth/guards/ProtectedRoute';
import { RealtimeProvider } from '../features/realtime/RealtimeProvider';
import { SavedListingsProvider } from '../features/saved/SavedListingsProvider';
import { PublicLayout } from '../layouts/PublicLayout';
import { HomePage } from '../pages/public/HomePage';
import { ScrollToTop } from './ScrollToTop';

/** Loads a named page export on demand so each visit only downloads the code it needs */
function page<T extends Record<string, ComponentType>>(loader: () => Promise<T>, name: keyof T) {
  return lazy(() => loader().then((module) => ({ default: module[name] })));
}

const DashboardLayout = page(() => import('../layouts/DashboardLayout'), 'DashboardLayout');
const BrowsePage = page(() => import('../pages/public/BrowsePage'), 'BrowsePage');
const ListingDetailPage = page(() => import('../pages/public/ListingDetailPage'), 'ListingDetailPage');
const SellerProfilePage = page(() => import('../pages/public/SellerProfilePage'), 'SellerProfilePage');
const StorePage = page(() => import('../pages/public/StorePage'), 'StorePage');
const LegalPage = page(() => import('../pages/public/LegalPage'), 'LegalPage');
const AboutPage = page(() => import('../pages/public/AboutPage'), 'AboutPage');
const FaqPage = page(() => import('../pages/public/FaqPage'), 'FaqPage');
const ContactPage = page(() => import('../pages/public/ContactPage'), 'ContactPage');
const NotFoundPage = page(() => import('../pages/public/NotFoundPage'), 'NotFoundPage');
const LoginPage = page(() => import('../features/auth/pages/LoginPage'), 'LoginPage');
const RegisterPage = page(() => import('../features/auth/pages/RegisterPage'), 'RegisterPage');
const ForgotPasswordPage = page(() => import('../features/auth/pages/ForgotPasswordPage'), 'ForgotPasswordPage');
const AdminDashboardPage = page(() => import('../pages/admin/AdminDashboardPage'), 'AdminDashboardPage');
const ModerationPage = page(() => import('../pages/admin/ModerationPage'), 'ModerationPage');
const UsersPage = page(() => import('../pages/admin/UsersPage'), 'UsersPage');
const ReportsPage = page(() => import('../pages/admin/ReportsPage'), 'ReportsPage');
const HistoryPage = page(() => import('../pages/admin/HistoryPage'), 'HistoryPage');
const CategoriesPage = page(() => import('../pages/admin/CategoriesPage'), 'CategoriesPage');
const SettingsPage = page(() => import('../pages/admin/SettingsPage'), 'SettingsPage');
const PromotionsPage = page(() => import('../pages/admin/PromotionsPage'), 'PromotionsPage');
const StoresPage = page(() => import('../pages/admin/StoresPage'), 'StoresPage');
const FollowingPage = page(() => import('../pages/account/FollowingPage'), 'FollowingPage');
const ComparePage = page(() => import('../pages/public/ComparePage'), 'ComparePage');
const MapPage = page(() => import('../pages/public/MapPage'), 'MapPage');
const MyPaymentsPage = page(() => import('../pages/account/MyPaymentsPage'), 'MyPaymentsPage');
const ChatsPage = page(() => import('../pages/admin/ChatsPage'), 'ChatsPage');
const MyStorePage = page(() => import('../pages/account/MyStorePage'), 'MyStorePage');
const UserDashboardPage = page(() => import('../pages/account/UserDashboardPage'), 'UserDashboardPage');
const MyListingsPage = page(() => import('../pages/account/MyListingsPage'), 'MyListingsPage');
const PostAdPage = page(() => import('../pages/account/PostAdPage'), 'PostAdPage');
const SavedPage = page(() => import('../pages/account/SavedPage'), 'SavedPage');
const MessagesPage = page(() => import('../pages/shared/MessagesPage'), 'MessagesPage');
const NotificationsPage = page(() => import('../pages/shared/NotificationsPage'), 'NotificationsPage');
const ProfilePage = page(() => import('../pages/shared/ProfilePage'), 'ProfilePage');

const guest = (element: ReactNode) => <GuestRoute>{element}</GuestRoute>;

export function AppRouter() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <RealtimeProvider>
          <ToastProvider>
            <SavedListingsProvider>
              <ScrollToTop />
              <Suspense fallback={<LoadingState fullScreen />}>
                <Routes>
                  {/* Public marketplace */}
                  <Route element={<PublicLayout />}>
                    <Route index element={<HomePage />} />
                    <Route path="search" element={<BrowsePage />} />
                    <Route path="listings/:id" element={<ListingDetailPage />} />
                    <Route path="sellers/:id" element={<SellerProfilePage />} />
                    <Route path="compare" element={<ComparePage />} />
                    <Route path="map" element={<MapPage />} />
                    <Route path="stores/:slug" element={<StorePage />} />
                    <Route path="about" element={<AboutPage />} />
                    <Route path="faq" element={<FaqPage />} />
                    <Route path="contact" element={<ContactPage />} />
                    <Route path="help" element={<LegalPage />} />
                    <Route path="safety" element={<LegalPage />} />
                    <Route path="terms" element={<LegalPage />} />
                    <Route path="privacy" element={<LegalPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>

                  {/* Guest-only auth */}
                  <Route path="login" element={guest(<LoginPage />)} />
                  <Route path="register" element={guest(<RegisterPage />)} />
                  <Route path="forgot-password" element={guest(<ForgotPasswordPage />)} />

                  <Route path="dashboard" element={<DashboardRedirect />} />

                  {/* Admin */}
                  <Route
                    path="admin"
                    element={
                      <ProtectedRoute allowedRoles={['admin']}>
                        <DashboardLayout />
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<Navigate to="dashboard" replace />} />
                    <Route path="dashboard" element={<AdminDashboardPage />} />
                    <Route path="moderation" element={<ModerationPage />} />
                    <Route path="reports" element={<ReportsPage />} />
                    <Route path="history" element={<HistoryPage />} />
                    <Route path="categories" element={<CategoriesPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                    <Route path="promotions" element={<PromotionsPage />} />
                    <Route path="users" element={<UsersPage />} />
                    <Route path="stores" element={<StoresPage />} />
                    <Route path="chats" element={<ChatsPage />} />
                    <Route path="notifications" element={<NotificationsPage />} />
                    <Route path="profile" element={<ProfilePage />} />
                  </Route>

                  {/* Member account: buying and selling */}
                  <Route
                    path="account"
                    element={
                      <ProtectedRoute allowedRoles={['user']}>
                        <DashboardLayout />
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<Navigate to="dashboard" replace />} />
                    <Route path="dashboard" element={<UserDashboardPage />} />
                    <Route path="listings" element={<MyListingsPage />} />
                    <Route path="listings/new" element={<PostAdPage />} />
                    <Route path="listings/:id/edit" element={<PostAdPage />} />
                    <Route path="store" element={<MyStorePage />} />
                    <Route path="payments" element={<MyPaymentsPage />} />
                    <Route path="saved" element={<SavedPage />} />
                    <Route path="following" element={<FollowingPage />} />
                    <Route path="messages" element={<MessagesPage />} />
                    <Route path="notifications" element={<NotificationsPage />} />
                    <Route path="profile" element={<ProfilePage />} />
                  </Route>
                </Routes>
              </Suspense>
            </SavedListingsProvider>
          </ToastProvider>
        </RealtimeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
