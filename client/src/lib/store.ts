import { useState, useSyncExternalStore, useCallback } from 'react';

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  tenant_id: string;
}

interface AppState {
  user: User | null;
  isAuthenticated: boolean;
  sidebarOpen: boolean;
  currentModule: string;
}

let state: AppState = {
  user: null,
  isAuthenticated: !!localStorage.getItem('hrb_token'),
  sidebarOpen: false,
  currentModule: 'dashboard',
};

const listeners = new Set<() => void>();
function notify() { listeners.forEach(l => l()); }
function subscribe(l: () => void) { listeners.add(l); return () => listeners.delete(l); }
function getSnapshot() { return state; }

export function useStore() {
  const s = useSyncExternalStore(subscribe, getSnapshot);
  return {
    ...s,
    login: (user: User, token: string) => {
      localStorage.setItem('hrb_token', token);
      localStorage.setItem('hrb_user', JSON.stringify(user));
      state = { ...state, user, isAuthenticated: true };
      notify();
    },
    logout: () => {
      localStorage.removeItem('hrb_token');
      localStorage.removeItem('hrb_user');
      state = { ...state, user: null, isAuthenticated: false };
      notify();
    },
    toggleSidebar: () => { state = { ...state, sidebarOpen: !state.sidebarOpen }; notify(); },
    setModule: (module: string) => { state = { ...state, currentModule: module }; notify(); },
  };
}

export default useStore;
