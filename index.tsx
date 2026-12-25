
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import EtfShareCard from './components/EtfShareCard';
import UnsubscribePage from './components/UnsubscribePage';
import { BrokerProvider } from './context/BrokerContext';
import { NotificationProvider } from './context/NotificationProvider';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const path = window.location.pathname.replace(/\/+$/, '');
const isShareRoute = path === '/share/etf-card';
const isUnsubscribe = path === '/unsubscribe';

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    {isShareRoute ? (
      <EtfShareCard />
    ) : isUnsubscribe ? (
      <UnsubscribePage />
    ) : (
      <BrokerProvider>
        <NotificationProvider>
          <App />
        </NotificationProvider>
      </BrokerProvider>
    )}
  </React.StrictMode>
);
