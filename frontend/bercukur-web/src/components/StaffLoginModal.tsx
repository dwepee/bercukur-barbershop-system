import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, Lock, X } from 'lucide-react'
import { apiClient, ApiClientError, IS_MOCK_MODE } from '../services/apiClient'
import type { StaffLoginResponse } from '../data/barbershopData'

interface StaffLoginModalProps {
  isOpen: boolean
  onClose: () => void
  onAuthenticated: (session: StaffLoginResponse) => void
}

const DEMO_ACCOUNTS = [
  { label: 'Owner', email: 'owner@bercukur.local' },
  { label: 'Admin', email: 'admin@bercukur.local' },
  { label: 'Barber', email: 'raka@bercukur.local' },
] as const

export function StaffLoginModal({
  isOpen,
  onClose,
  onAuthenticated,
}: StaffLoginModalProps) {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  if (!isOpen) return null

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setErrorMessage(null)
    setIsSubmitting(true)

    try {
      const response = await apiClient.loginStaff({ identifier, password })
      setIdentifier('')
      setPassword('')
      onAuthenticated(response)
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Autentikasi gagal.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end md:items-center justify-center bg-black/75 backdrop-blur-sm p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-login-title"
      onClick={onClose}
    >
      <div
        className="animate-panel-enter relative w-full max-w-md rounded-t-2xl md:rounded-2xl border border-white/12 bg-[rgba(10,10,10,0.88)] backdrop-blur-xl overflow-hidden text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/12 px-5 py-4 md:px-6">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] text-[#D7E2EA]/55">
              <Lock className="h-3 w-3" />
              <span>Portal Tim</span>
            </div>
            <h2 id="staff-login-title" className="mt-0.5 text-lg font-medium text-white">
              Masuk Workspace Staf
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Portal Tim"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-white/70 hover:border-white/40 hover:text-white transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-5 py-5 md:px-6 space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
            >
              {errorMessage}
            </div>
          )}

          <div>
            <label
              htmlFor="staff-identifier"
              className="block text-xs text-[#D7E2EA]/75 mb-1.5"
            >
              Email / Username
            </label>
            <input
              id="staff-identifier"
              type="text"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="nama@bercukur.local"
              className="w-full rounded-xl border border-white/15 bg-[#0C0C0C] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/50 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="staff-password"
              className="block text-xs text-[#D7E2EA]/75 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="staff-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-white/15 bg-[#0C0C0C] px-3.5 py-2.5 pr-10 text-sm text-white placeholder:text-white/30 focus:border-white/50 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white transition-colors"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-full bg-white px-5 py-2.5 text-sm font-medium text-[#050505] hover:bg-white/90 disabled:opacity-50 transition-colors"
          >
            {isSubmitting ? 'Memverifikasi...' : 'Masuk'}
          </button>

          {IS_MOCK_MODE && (
            <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-1.5 text-[11px] text-[#D7E2EA]/50">
              <span>Demo:</span>
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setIdentifier(acc.email)
                    setPassword('ChangeMe123!')
                    setErrorMessage(null)
                  }}
                  className="rounded-full border border-white/15 px-2.5 py-0.5 text-[#D7E2EA]/80 hover:border-white/40 hover:text-white transition-colors"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
