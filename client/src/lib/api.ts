import axios from 'axios'

const api = axios.create({
  baseURL: '/api/v1',
  headers: { 'Content-Type': 'application/json' },
})

// Inject auth token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('hrb_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// Handle 401
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('hrb_token')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

export default api

// Logistics API
export const logistics = {
  dashboard: () => api.get('/logistics/dashboard'),
  // Customers
  customers: {
    list: () => api.get('/logistics/customers'),
    create: (data: any) => api.post('/logistics/customers', data),
    get: (id: string) => api.get(`/logistics/customers/${id}`),
  },
  // Transport Requests
  requests: {
    list: () => api.get('/logistics/transport-requests'),
    create: (data: any) => api.post('/logistics/transport-requests', data),
  },
  // Shipments
  shipments: {
    list: (status?: string) => api.get('/logistics/shipments', { params: { status } }),
    create: (data: any) => api.post('/logistics/shipments', data),
    get: (id: string) => api.get(`/logistics/shipments/${id}`),
    confirmPickup: (id: string, otp: string) => api.post(`/logistics/shipments/${id}/confirm-pickup`, null, { params: { otp } }),
    confirmDelivery: (id: string, otp: string) => api.post(`/logistics/shipments/${id}/confirm-delivery`, null, { params: { otp } }),
  },
  // Vehicles
  vehicles: {
    list: () => api.get('/logistics/vehicles'),
    create: (data: any) => api.post('/logistics/vehicles', data),
    get: (id: string) => api.get(`/logistics/vehicles/${id}`),
  },
  // Drivers
  drivers: {
    list: () => api.get('/logistics/drivers'),
    create: (data: any) => api.post('/logistics/drivers', data),
    get: (id: string) => api.get(`/logistics/drivers/${id}`),
  },
  // Trips
  trips: {
    list: () => api.get('/logistics/trips'),
    create: (data: any) => api.post('/logistics/trips', data),
    get: (id: string) => api.get(`/logistics/trips/${id}`),
    start: (id: string) => api.post(`/logistics/trips/${id}/start`),
    complete: (id: string) => api.post(`/logistics/trips/${id}/complete`),
    tracking: (id: string) => api.get(`/logistics/trips/${id}/tracking`),
    addTracking: (id: string, data: any) => api.post(`/logistics/trips/${id}/tracking`, data),
  },
  // Incidents
  incidents: {
    list: () => api.get('/logistics/incidents'),
    create: (data: any) => api.post('/logistics/incidents', data),
  },
  // Expenses
  expenses: {
    list: () => api.get('/logistics/expenses'),
    create: (data: any) => api.post('/logistics/expenses', data),
  },
  // Invoices
  invoices: {
    list: () => api.get('/logistics/invoices'),
    create: (data: any) => api.post('/logistics/invoices', data),
  },
  // Notifications
  notifications: {
    list: () => api.get('/logistics/notifications'),
    markRead: (id: string) => api.post(`/logistics/notifications/${id}/read`),
  },
  // Documents
  documents: {
    list: (entityType?: string, entityId?: string) => api.get('/logistics/documents', { params: { entity_type: entityType, entity_id: entityId } }),
    upload: (data: any) => api.post('/logistics/documents', data),
  },
  // Reports
  reports: {
    operations: () => api.get('/logistics/reports/operations'),
  },
}
