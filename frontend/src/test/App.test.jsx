import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as apiClientModule from '../services/apiClient';

describe('NEXUS LMIS Frontend Shell', () => {
  it('renders dashboard shell with navigation and national overview', async () => {
    vi.spyOn(apiClientModule, 'fetchApiHealth').mockResolvedValue({
      status: 'ok',
      service: 'nexus-api-gateway',
      timestamp: new Date().toISOString()
    });

    window.history.pushState({}, '', '/dashboard');
    render(<App />);

    expect(screen.getByText('NEXUS LMIS')).toBeInTheDocument();
    expect(screen.getByText('National Overview Shell')).toBeInTheDocument();
    expect(await screen.findByText('API Gateway: Online')).toBeInTheDocument();
  });

  it('renders login placeholder view at /login', () => {
    window.history.pushState({}, '', '/login');
    render(<App />);

    expect(screen.getByText(/Day 1 Login Placeholder/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enter Dashboard Shell/i })).toBeInTheDocument();
  });
});
