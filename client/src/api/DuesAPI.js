// @flow

import axios from 'axios';
import { authConfig } from 'helpers/auth';

const get = (url: string, params?: Object) =>
  authConfig(params).then((config) => axios.get(url, config));
const put = (url: string, body: Object) =>
  authConfig().then((config) => axios.put(url, body, config));
const del = (url: string, body: Object) =>
  authConfig().then((config) => axios.delete(url, Object.assign(config, { data: body })));

export type DuesInput = {
  title: string,
  description?: string,
  amount: string | number, // dollars
  dueDate: string,          // YYYY-MM-DD
  statuses?: Array<string>
};

export default {
  // Member
  getMyDues: () => get('/api/dues/me'),
  reportPayment: (duesId: string, amount: string, method: string, note: string) =>
    put('/api/dues/payment', { duesId, amount, method, note }),
  withdrawPayment: (paymentId: string) => del('/api/dues/payment', { paymentId }),

  // Treasurer
  getAllDues: () => get('/api/dues/all'),
  getRoster: (duesId: string) => get('/api/dues/roster', { duesId }),
  getPendingPayments: () => get('/api/dues/pending'),
  createDues: (dues: DuesInput) => put('/api/dues', dues),
  updateDues: (duesId: string, changes: Object) =>
    put('/api/dues/update', Object.assign({ duesId }, changes)),
  deleteDues: (duesId: string) => del('/api/dues', { duesId }),
  setWaiver: (duesId: string, memberName: string, waived: boolean) =>
    put('/api/dues/waive', { duesId, memberName, waived }),
  recordPayment: (duesId: string, memberName: string, amount: string, method: string, note: string) =>
    put('/api/dues/payment', { duesId, memberName, amount, method, note }),
  reviewPayment: (paymentId: string, decision: 'confirmed' | 'rejected') =>
    put('/api/dues/payment/review', { paymentId, decision }),
  deletePayment: (paymentId: string) => del('/api/dues/payment', { paymentId }),
  updateSettings: (venmoHandle: string, zelleContact: string) =>
    put('/api/dues/settings', { venmoHandle, zelleContact })
};
