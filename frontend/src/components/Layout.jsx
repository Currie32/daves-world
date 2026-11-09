import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  GoogleAuthProvider,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAuth } from '../hooks/useAuth';

export default function Layout({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const isHome = location.pathname === '/';

  // Popups are unreliable in an installed Android PWA (the popup can open
  // detached from the standalone window and never return), so the installed app
  // uses a full redirect. Everywhere else a popup is used: redirect sign-in
  // silently fails in browsers that partition third-party storage, because the
  // auth domain (firebaseapp.com) differs from the page's origin.
  useEffect(() => {
    getRedirectResult(auth).catch(err => console.error('Sign-in redirect failed', err));
  }, []);

  function handleSignIn() {
    const provider = new GoogleAuthProvider();
    const installed = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    if (installed) {
      signInWithRedirect(auth, provider).catch(err => console.error('Sign-in failed', err));
      return;
    }
    signInWithPopup(auth, provider).catch(err => {
      if (err.code === 'auth/popup-blocked') {
        signInWithRedirect(auth, provider).catch(e => console.error('Sign-in failed', e));
      } else if (err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request') {
        console.error('Sign-in failed', err);
      }
    });
  }

  function handleSignOut() {
    signOut(auth).catch(() => {});
  }

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      minHeight: '100dvh',
      paddingTop: 'env(safe-area-inset-top)',
      paddingBottom: 'env(safe-area-inset-bottom)',
      paddingLeft: 'env(safe-area-inset-left)',
      paddingRight: 'env(safe-area-inset-right)',
    }}>
      {!isHome && (
        <nav style={{
          padding: '0.85rem 1.5rem',
          background: 'var(--color-surface)',
          borderBottom: '1px solid var(--color-border)',
        }}>
          <Link to="/" style={{
            fontFamily: 'var(--font-display)',
            fontSize: '1.4rem',
            lineHeight: 1.2,
            color: 'var(--color-text)',
            textDecoration: 'none',
            transition: 'color 0.15s',
          }}
            onMouseEnter={e => e.currentTarget.style.color = 'var(--color-accent)'}
            onMouseLeave={e => e.currentTarget.style.color = 'var(--color-text)'}
          >
            Dave's World
          </Link>
        </nav>
      )}
      <div style={{ flex: 1 }}>{children}</div>
      <footer style={{
        borderTop: '1px solid var(--color-border)',
        padding: '1.25rem 1.5rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem',
        color: 'var(--color-text-muted)',
        fontSize: '0.85rem',
      }}>
        <a
          href="https://github.com/Currie32"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'var(--color-text-muted)', transition: 'color 0.15s' }}
          onMouseEnter={e => e.target.style.color = 'var(--color-accent)'}
          onMouseLeave={e => e.target.style.color = 'var(--color-text-muted)'}
        >
          GitHub
        </a>
        {!loading && (
          user ? (
            <button
              onClick={handleSignOut}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--color-text-muted)',
                fontSize: '0.85rem',
                cursor: 'pointer',
                fontFamily: 'var(--font-display)',
                padding: 0,
              }}
            >
              Sign out
            </button>
          ) : (
            <button
              onClick={handleSignIn}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--color-text-muted)',
                fontSize: '0.85rem',
                cursor: 'pointer',
                fontFamily: 'var(--font-display)',
                padding: 0,
              }}
            >
              Sign in
            </button>
          )
        )}
      </footer>
    </div>
  );
}
