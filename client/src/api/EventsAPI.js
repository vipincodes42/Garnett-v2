// @flow

import axios from 'axios';
import { authConfig } from 'helpers/auth';

const get = (url: string, params?: Object) =>
  authConfig(params).then((config) => axios.get(url, config));
const put = (url: string, body: Object) =>
  authConfig().then((config) => axios.put(url, body, config));
const del = (url: string, body: Object) =>
  authConfig().then((config) => axios.delete(url, Object.assign(config, { data: body })));

export type EventInput = {
  title: string,
  description: string,
  location: string,
  category: string,
  start: number,
  end: number,
  capacity: number
};

export default {
  getEvents: (scope: 'upcoming' | 'past') => get('/api/events', { scope }),
  getEvent: (eventId: string) => get('/api/events/detail', { eventId }),
  rsvp: (eventId: string, response: 'going' | 'maybe' | 'no') =>
    put('/api/events/rsvp', { eventId, response }),
  checkIn: (eventId: string, code: string) => put('/api/events/checkin', { eventId, code }),

  // Managers
  getMembers: () => get('/api/events/members'),
  createEvent: (event: EventInput) => put('/api/events', event),
  updateEvent: (eventId: string, event: EventInput, resetCode?: boolean) =>
    put('/api/events/update', Object.assign({ eventId, resetCode }, event)),
  deleteEvent: (eventId: string) => del('/api/events', { eventId }),
  setAttendance: (eventId: string, memberName: string, present: boolean) =>
    put('/api/events/checkin', { eventId, memberName, present })
};
