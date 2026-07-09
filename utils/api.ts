import AsyncStorage from '@react-native-async-storage/async-storage';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://127.0.0.1:8001').replace(/\/+$/, '');


export const apiCall = async (endpoint: string, method: string = 'GET', body: any = null) => {
  const token = await AsyncStorage.getItem('userToken');

  const headers: any = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const config: any = {
    method,
    headers,
  };

  if (body) {
    if (method === 'POST' && endpoint.includes('login')) {
      // Login uses form data for OAuth2
      const formData = new URLSearchParams();
      formData.append('username', body.username);
      formData.append('password', body.password);
      config.body = formData.toString();
      config.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    } else {
      config.body = JSON.stringify(body);
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000); // 6 seconds timeout
  config.signal = controller.signal;

  try {
    const finalUrl = `${API_URL}${endpoint}`;
    console.log(`🚀 [fetch() Invoked] Sending request to: ${finalUrl}`);
    const response = await fetch(finalUrl, config);
    clearTimeout(timeoutId);
    let data;
    const text = await response.text();
    try {
      data = JSON.parse(text);
    } catch (e) {
      data = { detail: text || 'API request failed' };
    }

    if (!response.ok) {
      let errorMessage = 'API request failed';
      if (data && data.detail) {
        if (typeof data.detail === 'string') {
          errorMessage = data.detail;
        } else if (Array.isArray(data.detail)) {
          // Pydantic validation errors
          errorMessage = data.detail.map((err: any) => err.msg).join(', ');
        } else {
          errorMessage = JSON.stringify(data.detail);
        }
      }
      throw new Error(errorMessage);
    }

    return data;
  } catch (error: any) {
    clearTimeout(timeoutId);
    console.error('API Error:', error);
    if (error.name === 'AbortError' || error.message.includes('Aborted')) {
      throw new Error('Connection timed out. Ensure your phone is on the same Wi-Fi and port 8001 is allowed through Windows Firewall.');
    }
    throw error;
  }
};
