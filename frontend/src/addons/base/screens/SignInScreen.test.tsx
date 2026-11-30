import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { getSession, signOut } from '@/core/app/session'
import { jsonResponse as json, mockFetch } from '@/core/test/fetch'
import { SignInScreen } from './SignInScreen'

const NORTHSTAR = '6fd03a14-80fd-5476-a84e-ae0c2c0c6e4d'
const CEDAR = 'd3d1a2ca-f45e-5da5-8ef8-3486edc3fe4a'
const EMAIL = 'owner@northstar.example.test'
const PASSWORD = 'Sector7-demo-owner-2026!'
const token = { access_token: 'jwt', token_type: 'bearer', expires_in: 3600 }
const me = { user_id: 'owner-id', organization_id: NORTHSTAR, role: 'owner', email: EMAIL }
const fetchMock = mockFetch()

beforeEach(() => signOut())

function renderSignIn(from?: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <SignInScreen /> },
      { path: '/home', element: <p>Today</p> },
      { path: '/sales/orders/:number', element: <p>Order</p> },
    ],
    { initialEntries: [from === undefined ? '/' : { pathname: '/', state: { from } }] },
  )

  render(<RouterProvider router={router} />)
  return router
}

async function enterCredentials(organizationId = NORTHSTAR, email = EMAIL) {
  const user = userEvent.setup()
  await user.selectOptions(screen.getByLabelText('Organization'), organizationId)
  await user.type(screen.getByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), PASSWORD)
  return user
}

function acceptLogin(organizationId = NORTHSTAR, email = EMAIL) {
  fetchMock
    .mockResolvedValueOnce(json(token))
    .mockResolvedValueOnce(json({ ...me, organization_id: organizationId, email }))
}

describe('SignInScreen', () => {
  it('requires an organization and empty email and password fields', async () => {
    renderSignIn()
    expect(screen.getByLabelText('Organization')).toBeRequired()
    expect(screen.getByLabelText('Email')).toHaveValue('')
    expect(screen.getByLabelText('Password')).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: /Sign in/ }))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('names the four modules the product covers', () => {
    renderSignIn()

    expect(screen.getByText('Sales · Inventory · Procurement · Accounting')).toBeInTheDocument()
  })

  it.each([
    [NORTHSTAR, EMAIL, 'Northstar Electronics Demo'],
    [CEDAR, 'owner@cedar.example.test', 'Cedar Retail Demo'],
  ])('signs into the selected organization %s using the real API', async (id, email, name) => {
    const router = renderSignIn()
    acceptLogin(id, email)
    const user = await enterCredentials(id, email)
    await user.click(screen.getByRole('button', { name: /Sign in/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/home'))
    expect(fetchMock.mock.calls[0][0]).toBe('/api/base/auth/login')
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      organization_id: id,
      email,
      password: PASSWORD,
    })
    expect(fetchMock.mock.calls[1][0]).toBe('/api/base/auth/me')
    expect(fetchMock.mock.calls[1][1]?.headers).toMatchObject({ Authorization: 'Bearer jwt' })
    expect(getSession()?.organization).toEqual({ id, name })
    expect(getSession()?.user.role).toBe('Owner')
    expect(getSession()?.token).toBe('jwt')
  })

  it('returns a visitor to the screen that sent them to sign in', async () => {
    const router = renderSignIn('/sales/orders/SO-1044')
    acceptLogin()
    const user = await enterCredentials()
    await user.click(screen.getByRole('button', { name: /Sign in/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/sales/orders/SO-1044'))
  })

  it('submits on Enter from the password field', async () => {
    const router = renderSignIn()
    acceptLogin()
    const user = await enterCredentials()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(router.state.location.pathname).toBe('/home'))
  })

  it('shows rejected credentials without signing in and allows retry', async () => {
    const router = renderSignIn()
    fetchMock.mockResolvedValueOnce(
      json({ error: 'unauthorized', message: 'Invalid credentials' }, 401),
    )
    const user = await enterCredentials()
    await user.click(screen.getByRole('button', { name: /Sign in/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Check your organization, email, and password.',
    )
    expect(router.state.location.pathname).toBe('/')
    expect(getSession()).toBeNull()
    acceptLogin()
    await user.click(screen.getByRole('button', { name: /Sign in/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/home'))
  })

  it('shows connection failures and leaves the form usable', async () => {
    renderSignIn()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const user = await enterCredentials()
    await user.click(screen.getByRole('button', { name: /Sign in/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server')
    expect(screen.getByRole('button', { name: /Sign in/ })).toBeEnabled()
    expect(getSession()).toBeNull()
  })

  it('does not sign in if the current-user lookup fails', async () => {
    renderSignIn()
    fetchMock.mockResolvedValueOnce(json(token)).mockResolvedValueOnce(json({}, 500))
    const user = await enterCredentials()
    await user.click(screen.getByRole('button', { name: /Sign in/ }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(getSession()).toBeNull()
  })

  it('disables the form while checking credentials and prevents duplicate submissions', async () => {
    const router = renderSignIn()
    let finish!: (response: Response) => void
    fetchMock
      .mockImplementationOnce(() => new Promise<Response>((resolve) => {
        finish = resolve
      }))
      .mockResolvedValueOnce(json(me))
    const user = await enterCredentials()
    await user.click(screen.getByRole('button', { name: /Sign in/ }))
    const pending = screen.getByRole('button', { name: /Signing in/ })
    expect(pending).toBeDisabled()
    expect(screen.getByLabelText('Organization')).toBeDisabled()
    expect(getSession()).toBeNull()
    await user.click(pending)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    finish(json(token))
    await waitFor(() => expect(router.state.location.pathname).toBe('/home'))
  })

  it('leaves password recovery and org creation unwired', () => {
    renderSignIn()

    expect(screen.getByRole('button', { name: 'Forgot password?' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Create an organization' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})
