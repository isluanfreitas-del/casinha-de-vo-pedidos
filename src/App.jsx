import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import MenuPage from './pages/MenuPage';
import OrderTrackingPage from './pages/OrderTrackingPage';
import CaixaPage from './pages/CaixaPage';
import KitchenPage from './pages/KitchenPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<MenuPage />} />
        <Route path="/pedido/:id" element={<OrderTrackingPage />} />
        <Route path="/caixa" element={<CaixaPage />} />
        <Route path="/cozinha" element={<KitchenPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
