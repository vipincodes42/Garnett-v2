// @flow

import { initializeFirebase, loadFirebase } from 'helpers/functions';

// The dues and events APIs check a Firebase ID token instead of trusting a
// displayName from the client. This waits for Firebase to restore the
// signed-in user, then returns axios config with the token attached.
export function authConfig(params?: Object): Promise<Object> {
  return initializeFirebase()
  .then(() => loadFirebase('auth'))
  .then(() => new Promise((resolve, reject) => {
    const { firebase } = window;
    const unsubscribe = firebase.auth().onAuthStateChanged((user) => {
      unsubscribe();
      if (!user) {
        reject(new Error('Please log in again.'));
        return;
      }
      user.getIdToken().then(resolve, reject);
    });
  }))
  .then((token) => ({
    headers: { Authorization: `Bearer ${token}` },
    params
  }));
}

// Turns an axios error into something worth showing in a snackbar
export function errorMessage(error: any): string {
  const { response } = error || {};
  if (response) {
    if (typeof response.data === 'string' && response.data && response.data.length < 200) {
      return response.data;
    }
    if (response.status === 403) return 'You don\'t have access to do that.';
    if (response.status === 401) return 'Please log in again.';
  }
  return (error && error.message) || 'Something went wrong.';
}

export function formatMoney(cents: number): string {
  return `$${(cents / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}
