import { getAuth } from 'firebase/auth';

// Set your backend API base URL here
export const API_BASE_URL = process.env.REACT_APP_API_BASE_URL || "http://localhost:5000/api";

export function getApiUrl() {
  let url = API_BASE_URL;
  if (url.endsWith('/')) url = url.slice(0, -1);
  return url;
}

// ✅ UPDATED — allows search/location query
export async function fetchClinics(location = "") {
  const url = `${getApiUrl()}/clinics?location=${encodeURIComponent(location)}`;
  console.debug('Fetching clinics from:', url);

  let token = null;
  try {
    token = await getAuth().currentUser?.getIdToken();
  } catch (e) {
    console.debug('No auth token available:', e);
  }

  const headers = {
    'Accept': 'application/json',
    'Content-Type': 'application/json'
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers,
      credentials: 'include',
      mode: 'cors'
    });

    if (!response.ok) {
      console.error('Failed to fetch clinics:', response.status, response.statusText);
      throw new Error(`Failed to fetch clinics: ${response.status}`);
    }

    const data = await response.json();
    console.debug('Received clinics data:', data);
    return data;
  } catch (error) {
    console.error('Error fetching clinics:', error);
    throw error;
  }
}

// Helper to always include token if logged in
export async function fetchWithAuth(url, options = {}) {
  let token = null;
  try {
    token = await getAuth().currentUser?.getIdToken();
  } catch {}
  options.headers = options.headers || {};
  if (token) options.headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, options);
}

// Debug wrapper for fetch
export async function debugFetch(url, options) {
  console.debug('API fetch:', url, options);
  return fetch(url, options);
}

// Example usage for other API calls:
// export async function someApiCall() {
//   const response = await fetch(`${getApiUrl()}/some-endpoint`);
//   ...
// } 