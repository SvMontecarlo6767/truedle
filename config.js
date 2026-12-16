export const GAME_NAME = 'TRUEDLE';
// Dev tools and future cases only on this computer, never on the published site
export const DEV_MODE = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname);

// Public by design: this only names the project. Access is controlled by firestore.rules.
export const FIREBASE = {
  apiKey: 'AIzaSyD_PmV0-tIiihKS5DPFV8SN1VrssKIPiOA',
  authDomain: 'truedle.firebaseapp.com',
  projectId: 'truedle',
  appId: '1:958194169591:web:4eeb9c427201d7587bc5f2',
};
