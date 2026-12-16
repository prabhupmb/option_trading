
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import EtfShareCard from './components/EtfShareCard';
import { BrokerProvider } from './context/BrokerContext';
import { NotificationProvider } from './context/NotificationProvider';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const isShareRoute = window.location.pathname === '/share/etf-card';

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    {isShareRoute ? (
      <EtfShareCard />
    ) : (
      <BrokerProvider>
        <NotificationProvider>
          <App />
        </NotificationProvider>
      </BrokerProvider>
    )}
  </React.StrictMode>
);
