import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  isSigningIn: boolean;
  notice: string | null;
}

export function AuthGate({ onSignIn, isSigningIn, notice }: AuthGateProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 grid lg:grid-cols-12">
      <div className="lg:col-span-7 relative hidden lg:flex flex-col justify-between overflow-hidden border-r border-slate-800/80">
        {!imgFailed ? (
          <img
            src="/src/assets/images/auth_security_backdrop_1798542427979.jpg"
            alt="Layered architectural monoliths representing identity access boundaries"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/55 to-slate-950/40" />

        <div className="relative z-10 p-10">
          <div className="text-lg font-semibold tracking-tight text-white">PermissionDrift</div>
        </div>

        <div className="relative z-10 p-10 max-w-xl">
          <h1 className="text-3xl font-semibold tracking-tight text-white leading-tight [text-wrap:balance]">
            Continuous visibility into every access permission change.
          </h1>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed">
            Monitor Microsoft Entra ID, Google Workspace, and Okta for unexpected privilege increases, new administrator assignments, group membership changes, and expired temporary access.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-6 border-t border-slate-700/60 pt-6 text-xs text-slate-300">
            <div>
              <div className="font-medium text-white">Deterministic Diffs</div>
              <div className="mt-1 text-slate-400">Snapshot-to-snapshot change classification</div>
            </div>
            <div>
              <div className="font-medium text-white">Encrypted Vault</div>
              <div className="mt-1 text-slate-400">AES-256-GCM credentials kept server-side</div>
            </div>
            <div>
              <div className="font-medium text-white">Tenant Isolation</div>
              <div className="mt-1 text-slate-400">Role-based access and immutable audit trails</div>
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 flex flex-col justify-center px-8 py-12 sm:px-14">
        <div className="w-full max-w-sm mx-auto">
          <div className="flex items-center gap-2.5 lg:hidden mb-8">
            <ShieldCheck className="w-5 h-5 text-blue-500" />
            <span className="text-lg font-semibold text-white">PermissionDrift</span>
          </div>

          <h2 className="text-2xl font-semibold tracking-tight text-white">
            Sign in to your workspace
          </h2>
          <p className="mt-2 text-sm text-slate-400 leading-relaxed">
            Authenticate with your verified account to manage tenant organizations, connect identity providers, and review permission drift findings.
          </p>

          <button
            type="button"
            onClick={() => void onSignIn()}
            disabled={isSigningIn}
            className="mt-8 w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-md bg-white text-slate-900 text-sm font-medium hover:bg-slate-100 disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
          >
            <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>

          {notice && (
            <p role="alert" className="mt-4 text-xs text-amber-400 bg-amber-950/40 border border-amber-900/60 rounded-md px-3 py-2">
              {notice}
            </p>
          )}

          <div className="mt-8 pt-6 border-t border-slate-800/80 text-xs text-slate-500 space-y-1.5">
            <div>Access requires a verified email identity.</div>
            <div>OAuth provider tokens are never exposed to browser storage.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
