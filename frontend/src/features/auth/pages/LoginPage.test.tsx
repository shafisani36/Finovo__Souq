import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../api/errors';
import type { User } from '../../../types';
import { AuthContext, type AuthContextValue } from '../context/auth-context';
import { LoginPage } from './LoginPage';

const member = { id: 'u1', name: 'Sara', email: 'sara@example.com', role: 'user', accountType: 'seller', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' } as User;

function Where() {
  const location = useLocation();
  return <p>at {location.pathname}</p>;
}

const renderLogin = (login: AuthContextValue['login'], path = '/login') => {
  const auth = { user: null, isAuthenticated: false, isLoading: false, login } as AuthContextValue;
  render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
};

const fill = (email: string, password: string) => {
  fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
};

describe('LoginPage', () => {
  it('checks the fields before calling the server', () => {
    const login = vi.fn();
    renderLogin(login);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();

    fill('not-an-email', 'secret123');
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('signs in with a tidied email and goes to the safe redirect', async () => {
    const login = vi.fn().mockResolvedValue(member);
    renderLogin(login, '/login?redirect=%2Faccount%2Fpayments');
    fill('  Sara@Example.com ', 'secret123');
    await waitFor(() => expect(screen.getByText('at /account/payments')).toBeInTheDocument());
    expect(login).toHaveBeenCalledWith('sara@example.com', 'secret123');
  });

  it('never follows a redirect to another site', async () => {
    renderLogin(vi.fn().mockResolvedValue(member), '/login?redirect=https%3A%2F%2Fevil.example');
    fill('sara@example.com', 'secret123');
    await waitFor(() => expect(screen.getByText('at /account/dashboard')).toBeInTheDocument());
  });

  it('shows the server message when sign in fails', async () => {
    renderLogin(vi.fn().mockRejectedValue(new ApiError('Email or password is wrong', 401)));
    fill('sara@example.com', 'wrong-pass');
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong');
  });

  it('can show the password while typing', () => {
    renderLogin(vi.fn());
    const password = screen.getByLabelText(/^Password/);
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
  });
});
