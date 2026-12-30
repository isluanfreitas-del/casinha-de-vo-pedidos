import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import MenuPage from './pages/MenuPage';
import OrderTrackingPage from './pages/OrderTrackingPage';
import CaixaPage from './pages/CaixaPage';
import KitchenPage from './pages/KitchenPage';

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error('Erro capturado pelo AppErrorBoundary:', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-[#FBF3E7] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full border border-[#EBDCCB] shadow-xl text-center space-y-3">
            <h1 className="font-display text-xl font-extrabold text-[#9B2B1B]">
              Ops! Algo bloqueou a tela neste navegador
            </h1>
            <p className="text-xs text-[#5C3D2E]">
              Verifique se cookies ou JavaScript não estão bloqueados na barra de endereço e tente recarregar.
            </p>
            <p className="text-[11px] font-mono bg-[#FFF8EF] border border-[#EBDCCB] rounded-xl p-2.5 text-[#7A5948] break-words">
              {String(this.state.error?.message || this.state.error)}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#9B2B1B] text-white text-xs font-extrabold cursor-pointer"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<MenuPage />} />
          <Route path="/pedido/:id" element={<OrderTrackingPage />} />
          <Route path="/caixa" element={<CaixaPage />} />
          <Route path="/cozinha" element={<KitchenPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppErrorBoundary>
  );
}
