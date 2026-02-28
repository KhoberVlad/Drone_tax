import { useState } from 'react';
import ManualCreate from './pages/ManualCreate';
import ImportCSV from './pages/ImportCSV';
import OrdersList from './pages/OrdersList';
import './styles.css';

type Tab = 'orders' | 'create' | 'import';

export default function App() {
  const [tab, setTab] = useState<Tab>('orders');

  return (
    <div className="app">
      <header className="header">
        <div className="header-inner">
          <div className="logo">
            <span className="logo-icon">⬡</span>
            <div>
              <div className="logo-title">DroneTax</div>
              <div className="logo-sub">Instant Wellness Kits · Tax Engine</div>
            </div>
          </div>
          <nav className="nav">
            {(['orders', 'create', 'import'] as Tab[]).map((t) => (
              <button
                key={t}
                className={`nav-btn ${tab === t ? 'active' : ''}`}
                onClick={() => setTab(t)}
              >
                {t === 'orders' && '📋 Orders'}
                {t === 'create' && '✚ Manual'}
                {t === 'import' && '⬆ Import CSV'}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="main">
        {tab === 'orders' && <OrdersList />}
        {tab === 'create' && <ManualCreate />}
        {tab === 'import' && <ImportCSV />}
      </main>
    </div>
  );
}
