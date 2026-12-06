import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import API_BASE_URL from "./api";
import "./AuthGate.css";

const API_BASE = `${API_BASE_URL}/api/auth`;
const TOKEN_KEY = "cryptofin_auth_token";

export default function AuthGate({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [mode, setMode] = useState("login");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileTarget, setProfileTarget] = useState(null);

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
  });

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      if (!token) {
        setCheckingSession(false);
        return;
      }

      try {
        const response = await fetch(`${API_BASE}/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        const data = await response.json();

        if (!response.ok || data.status !== "success") {
          localStorage.removeItem(TOKEN_KEY);
          if (active) {
            setToken(null);
            setUser(null);
          }
          return;
        }

        if (active) setUser(data.user);
      } catch {
        if (active) {
          setMessage("Cannot connect to CryptoFin server. Please start the backend.");
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    restoreSession();

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token || !user) {
      setProfileTarget(null);
      return;
    }

    const findTopbar = () => {
      const target = document.querySelector(".topbar-right");
      if (target) setProfileTarget(target);
    };

    findTopbar();

    const observer = new MutationObserver(findTopbar);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => observer.disconnect();
  }, [token, user]);

  useEffect(() => {
    function closeOnOutsideClick(event) {
      if (!event.target.closest(".auth-profile-wrapper")) {
        setProfileOpen(false);
      }
    }

    document.addEventListener("click", closeOnOutsideClick);
    return () => document.removeEventListener("click", closeOnOutsideClick);
  }, []);

  function updateField(event) {
    setForm((previous) => ({
      ...previous,
      [event.target.name]: event.target.value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");

    if (mode === "register" && form.full_name.trim().length < 2) {
      setMessage("Please enter your full name.");
      return;
    }

    if (!form.email.trim() || !form.password) {
      setMessage("Please enter your email and password.");
      return;
    }

    if (mode === "register" && form.password.length < 10) {
      setMessage("Password must contain at least 10 characters.");
      return;
    }

    setLoading(true);

    try {
      const endpoint = mode === "register" ? "register" : "login";

      const payload =
        mode === "register"
          ? {
              full_name: form.full_name.trim(),
              email: form.email.trim(),
              password: form.password,
            }
          : {
              email: form.email.trim(),
              password: form.password,
            };

      const response = await fetch(`${API_BASE}/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok || data.status !== "success") {
        setMessage(data.message || "Authentication failed. Please try again.");
        return;
      }

      localStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
      setUser(data.user);
      setForm({ full_name: "", email: "", password: "" });
    } catch {
      setMessage("Unable to connect to the server. Check that the backend is running.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    const currentToken = token;

    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setProfileOpen(false);
    setProfileTarget(null);
    setMode("login");
    setMessage("");

    try {
      if (currentToken) {
        await fetch(`${API_BASE}/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${currentToken}` },
        });
      }
    } catch {
      // The browser session is already cleared.
    }
  }

  if (checkingSession) {
    return (
      <div className="auth-loading">
        <div className="auth-spinner" />
        <p>Loading CryptoFin...</p>
      </div>
    );
  }

  if (token && user) {
    return (
      <>
        {children}

        {profileTarget &&
          createPortal(
            <div className="auth-profile-wrapper">
              <button
                type="button"
                className="auth-profile-trigger"
                onClick={() => setProfileOpen((open) => !open)}
                aria-expanded={profileOpen}
                aria-label="Open account menu"
              >
                <span className="auth-profile-avatar">
                  {(user.full_name || "U").charAt(0).toUpperCase()}
                </span>
                <span className="auth-profile-name">
                  {user.full_name}
                </span>
                <span className="auth-profile-chevron">⌄</span>
              </button>

              {profileOpen && (
                <div className="auth-profile-dropdown">
                  <div className="auth-dropdown-user">
                    <span className="auth-profile-avatar large">
                      {(user.full_name || "U").charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <strong>{user.full_name}</strong>
                      <span>{user.email}</span>
                    </div>
                  </div>

                  <div className="auth-dropdown-divider" />

                  <div className="auth-account-label">
                    Signed in to CryptoFin
                  </div>

                  <button
                    type="button"
                    className="auth-signout-button"
                    onClick={handleLogout}
                  >
                    <span>↪</span>
                    Sign out
                  </button>
                </div>
              )}
            </div>,
            profileTarget
          )}
      </>
    );
  }

  return (
    <main className="auth-page">
      <div className="auth-background-glow auth-glow-one" />
      <div className="auth-background-glow auth-glow-two" />

      <section className="auth-card">
        <div className="auth-brand">
          <div className="auth-brand-icon">C</div>
          <span>Crypto<span>Fin</span></span>
        </div>

        <div className="auth-heading">
          <span className="auth-eyebrow">CRYPTO MARKET INTELLIGENCE</span>
          <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
          <p>
            {mode === "login"
              ? "Sign in to continue to your financial intelligence dashboard."
              : "Join CryptoFin and explore smarter cryptocurrency insights."}
          </p>
        </div>

        <div className="auth-mode-switch">
          <button
            type="button"
            className={mode === "login" ? "active" : ""}
            onClick={() => {
              setMode("login");
              setMessage("");
            }}
          >
            Sign in
          </button>

          <button
            type="button"
            className={mode === "register" ? "active" : ""}
            onClick={() => {
              setMode("register");
              setMessage("");
            }}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === "register" && (
            <label>
              Full name
              <input
                name="full_name"
                type="text"
                placeholder="Enter your full name"
                value={form.full_name}
                onChange={updateField}
                maxLength={100}
                autoComplete="name"
                required
              />
            </label>
          )}

          <label>
            Email address
            <input
              name="email"
              type="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={updateField}
              autoComplete="email"
              required
            />
          </label>

          <label>
            Password
            <input
              name="password"
              type="password"
              placeholder="Enter your password"
              value={form.password}
              onChange={updateField}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "register" ? 10 : undefined}
              maxLength={128}
              required
            />
          </label>

          {mode === "register" && (
            <p className="auth-password-hint">
              Use at least 10 characters.
            </p>
          )}

          {message && (
            <div className="auth-message" role="alert">
              {message}
            </div>
          )}

          <button className="auth-submit" type="submit" disabled={loading}>
            {loading
              ? "Please wait..."
              : mode === "login"
                ? "Sign in to CryptoFin"
                : "Create CryptoFin account"}
            {!loading && <span>→</span>}
          </button>
        </form>

        <div className="auth-footer">
          <span>CryptoFin</span>
          <span>Market intelligence · Risk analytics · AI insights</span>
        </div>
      </section>
    </main>
  );
}