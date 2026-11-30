import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button } from '@/core/components/ui/Button'
import { Field } from '@/core/components/ui/Field'
import { operationLabels } from '@/core/app/registry'
import { signInWithPassword } from '@/core/app/session'
import { ApiError } from '@/core/lib/api'
import { demoOrganizations } from '../demoOrganizations'

export function SignInScreen() {
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/home'
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const organization = demoOrganizations.find((item) => item.id === data.get('organization'))
    if (!organization) {
      setError('Select an organization to continue.')
      return
    }
    setError(null)
    setPending(true)
    try {
      await signInWithPassword({
        organizationId: organization.id,
        organizationName: organization.name,
        email: String(data.get('email') ?? ''),
        password: String(data.get('password') ?? ''),
      })
      navigate(from, { replace: true })
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.status === 401
            ? 'Check your organization, email, and password.'
            : cause.message
          : 'Could not sign in. Please try again.',
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="relative min-h-screen bg-canvas">
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-70"
        style={{
          backgroundImage: 'radial-gradient(var(--color-line-strong) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      <div className="relative">
        <div className="px-gutter py-8">
          <span className="display text-lg">Sector 7</span>
        </div>

        <div className="flex justify-center px-gutter pt-16">
          <div className="rise w-full max-w-[26rem] rounded-card border border-line bg-surface p-9">
            <h1 className="display text-3xl">Sign in</h1>
            <p className="mt-2 text-md text-ink-muted">Use your work email.</p>

            <form onSubmit={handleSubmit} className="mt-7">
              <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
                <legend className="sr-only">Sign-in details</legend>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="organization" className="text-sm text-ink-muted">
                    Organization
                  </label>
                  <select
                    id="organization"
                    name="organization"
                    required
                    defaultValue=""
                    className="h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-base focus:border-accent focus:outline-none"
                  >
                    <option value="" disabled>
                      Select your organization
                    </option>
                    {demoOrganizations.map((organization) => (
                      <option key={organization.id} value={organization.id}>
                        {organization.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Field
                  label="Email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  required
                />
                <Field
                  label="Password"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                />

                <Button
                  type="submit"
                  variant="primary"
                  shortcut="↵"
                  aria-busy={pending}
                  className="mt-2 h-10 w-full"
                >
                  {pending ? 'Signing in…' : 'Sign in'}
                </Button>
              </fieldset>
              {error && (
                <p role="alert" className="mt-4 text-sm text-negative">
                  {error}
                </p>
              )}
            </form>

            <div className="mt-5 flex items-center justify-between text-base">
              <button
                type="button"
                aria-disabled="true"
                title="Not wired up yet"
                className="text-ink-muted"
              >
                Forgot password?
              </button>
              <button
                type="button"
                aria-disabled="true"
                title="Not wired up yet"
                className="text-accent"
              >
                Create an organization
              </button>
            </div>

            <p className="mt-7 border-t border-line pt-5 text-center text-base text-ink-faint">
              {operationLabels.join(' · ')}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
