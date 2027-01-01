import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './shared/AuthContext';
import { ToastProvider } from './shared/ToastContext';
import ProtectedRoute from './shared/ProtectedRoute';
import { ROLE_HOME } from './shared/constants';
import LoginPage from './pages/login/LoginPage';
import PosPage from './pages/pos/PosPage';
import KitchenPage from './pages/kitchen/KitchenPage';
import AdminPage from './pages/admin/AdminPage';

function HomeRedirect() {
  const { user, isAuthenticated, loading } = useAuth();
  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_HOME[user.role] || '/pos'} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/pos"
              element={
                <ProtectedRoute allowedRoles={['admin', 'waiter', 'cashier']}>
                  <PosPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/kitchen"
              element={
                <ProtectedRoute allowedRoles={['admin', 'kitchen', 'waiter', 'cashier']}>
                  <KitchenPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['admin', 'maintenance']}>
                  <AdminPage />
                </ProtectedRoute>
              }
            />
            <Route path="/" element={<HomeRedirect />} />
            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
