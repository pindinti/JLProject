import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  authClient,
  checkWorkspaceAccess,
  listMyWorkspaces,
  type WorkspaceSummary,
  sendEmailVerificationCode,
  verifyEmailCode
} from "./auth";
import { messages } from "./locales/pt-BR";
import { Products } from "./Products";
import { Settings } from "./Settings";
import { getFirstName, getGreeting } from "./design/header";
import { canLeavePage, pushRoute, routeChanged } from "./navigation";

type View = "loading" | "login" | "recovery" | "reset" | "verify" | "pending" | "restorationError" | "adminDenied" | "products" | "settings";
type SettingsTab = "calendar" | "administration";
const sessionRestoreTimeoutMs = 15_000;

function withSessionRestoreTimeout<T>(operation: Promise<T>): Promise<T> {
  let timer = 0;
  return Promise.race([
    operation,
    new Promise<T>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error("Session restoration timed out.")), sessionRestoreTimeoutMs);
    })
  ]).finally(() => window.clearTimeout(timer));
}

export function App() {
  const [view, setView] = useState<View>(() => window.location.pathname === "/reset-password" ? "reset" : "loading");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [adminWorkspace, setAdminWorkspace] = useState<WorkspaceSummary | null>(null);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>("calendar");
  const [currentWorkspace, setCurrentWorkspace] = useState<WorkspaceSummary | null>(null);
  const [authenticatedUserId, setAuthenticatedUserId] = useState<string | null>(null);
  const [firstName, setFirstName] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [resetToken, setResetToken] = useState<string | null>(() =>
    window.location.pathname === "/reset-password"
      ? new URLSearchParams(window.location.search).get("token")
      : null
  );
  const sessionRequest = useRef(0);
  const showGlobalHeader = ["pending", "adminDenied", "products", "settings"].includes(view);
  const authTitle = view === "login" ? messages.loginTitle : view === "recovery" ? messages.recoveryTitle
    : view === "reset" ? messages.resetTitle : view === "verify" ? messages.verificationTitle
      : view === "restorationError" ? messages.sessionCheckTitle : messages.applicationSubtitle;
  const [activePath, setActivePath] = useState(() => window.location.pathname);
  const workspaceAvailable = Boolean(currentWorkspace);

  useEffect(() => {
    if (!showGlobalHeader || !workspaceAvailable) return;
    const readRoute = () => ({ href: window.location.href, state: window.history.state });
    let current = readRoute();
    let restoring = false;
    const sync = () => {
      current = readRoute();
      const path = window.location.pathname;
      setActivePath(path);
      if (path.startsWith("/produtos")) setView("products");
      else if (path === "/configuracoes") setView("settings");
    };
    sync();
    const onPop = (event: PopStateEvent) => {
      if (restoring) {
        restoring = false;
        event.stopImmediatePropagation();
        return;
      }
      if (canLeavePage()) { sync(); return; }
      event.stopImmediatePropagation();
      const targetIndex = event.state?.jlIndex;
      const currentIndex = current.state?.jlIndex ?? 0;
      if (typeof targetIndex === "number" && currentIndex !== targetIndex) {
        restoring = true;
        window.history.go(currentIndex - targetIndex);
      } else {
        window.history.pushState(current.state, "", current.href);
      }
    };
    window.addEventListener(routeChanged, sync);
    window.addEventListener("popstate", onPop, true);
    return () => {
      window.removeEventListener(routeChanged, sync);
      window.removeEventListener("popstate", onPop, true);
    };
  }, [showGlobalHeader, workspaceAvailable]);

  function navigate(path: string) {
    if (path === "/configuracoes" && view === "settings") return;
    if (!canLeavePage()) return;
    if (path === window.location.pathname) window.dispatchEvent(new Event(routeChanged));
    else pushRoute(path);
  }

  function openProducts(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate("/produtos");
  }

  useEffect(() => {
    const interval = window.setInterval(() => setCurrentTime(new Date()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const refreshSession = useCallback(async (showLoading = true) => {
    const requestNumber = ++sessionRequest.current;
    if (showLoading) setView("loading");
    setMessage("");
    if (!authClient) {
      setMessage(messages.configurationError);
      setView("restorationError");
      return;
    }

    try {
      const result = await withSessionRestoreTimeout(authClient.getSession());
      if (requestNumber !== sessionRequest.current) return;
      const token = result.data?.session?.token;
      if (result.error) {
        setMessage(messages.networkError);
        setView("restorationError");
        return;
      }
      if (!result.data?.session) {
        setAdminWorkspace(null);
        setCurrentWorkspace(null);
        setAuthenticatedUserId(null);
        setFirstName(null);
        window.history.replaceState(null, "", "/");
        setView("login");
        return;
      }
      setFirstName(getFirstName(result.data.user?.name, result.data.user?.email));
      if (!token) {
        setMessage(messages.networkError);
        setView("restorationError");
        return;
      }

      const access = await withSessionRestoreTimeout(checkWorkspaceAccess(token));
      if (requestNumber !== sessionRequest.current) return;
      if (access.status === "pending") {
        setAuthenticatedUserId(null);
        setAdminWorkspace(null);
        setCurrentWorkspace(null);
        setView("pending");
      } else if (access.status === "authorized") {
        setAuthenticatedUserId(access.actorId);
        const workspaces = await withSessionRestoreTimeout(listMyWorkspaces(token));
        if (requestNumber !== sessionRequest.current) return;
        const admin = workspaces.find((workspace) => workspace.role === "admin") ?? null;
        setAdminWorkspace(admin);
        setCurrentWorkspace(workspaces[0] ?? null);
        const pathname = window.location.pathname;
        if (pathname === "/administracao") {
          if (admin) {
            window.history.replaceState(null, "", "/configuracoes");
            setSettingsInitialTab("administration");
            setView("settings");
          } else setView("adminDenied");
        } else if (pathname.startsWith("/configuracoes")) setView("settings");
        else if (workspaces.length > 0) {
          if (!pathname.startsWith("/produtos")) window.history.replaceState(null, "", "/produtos");
          setView("products");
        } else setView("pending");
      } else if (access.status === "expired") {
        setMessage(messages.sessionError);
        setView("restorationError");
      } else {
        setMessage(messages.networkError);
        setView("restorationError");
      }
    } catch {
      if (requestNumber !== sessionRequest.current) return;
      sessionRequest.current++;
      setMessage(messages.networkError);
      setView("restorationError");
    }
  }, []);

  useEffect(() => {
    if (window.location.pathname === "/reset-password") {
      window.history.replaceState(null, "", "/reset-password");
      return;
    }

    let active = true;
    const requestVersion = sessionRequest;
    queueMicrotask(() => { if (active) void refreshSession(); });
    const handleFocus = () => void refreshSession(false);
    window.addEventListener("focus", handleFocus);
    return () => {
      active = false;
      requestVersion.current++;
      window.removeEventListener("focus", handleFocus);
    };
  }, [refreshSession]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authClient) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await authClient.signIn.email({ email, password });
      setPassword("");
      if (result.error) {
        setMessage(messages.loginError);
      } else {
        await refreshSession();
      }
    } catch {
      setMessage(messages.loginError);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!authClient) return;
    sessionRequest.current++;
    setBusy(true);
    setMessage("");
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setMessage(messages.networkError);
      } else {
        setAdminWorkspace(null);
        setCurrentWorkspace(null);
        setAuthenticatedUserId(null);
        setFirstName(null);
        window.history.replaceState(null, "", "/");
        setView("login");
      }
    } catch {
      setMessage(messages.networkError);
    } finally {
      setBusy(false);
    }
  }

  async function requestRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authClient) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await authClient.requestPasswordReset({
        email,
        redirectTo: `${window.location.origin}/reset-password`
      });
      setMessage(result.error ? messages.recoveryError : messages.recoverySent);
    } catch {
      setMessage(messages.recoveryError);
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authClient || !resetToken) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await authClient.resetPassword({ newPassword: password, token: resetToken });
      setPassword("");
      if (result.error) {
        setMessage(messages.resetError);
      } else {
        setResetToken(null);
        window.history.replaceState(null, "", "/");
        setView("login");
        setMessage(messages.resetSuccess);
      }
    } catch {
      setMessage(messages.resetError);
    } finally {
      setBusy(false);
    }
  }

  async function sendVerificationCode() {
    if (!authClient || !email) return;
    setBusy(true);
    setMessage("");
    try {
      const sent = await sendEmailVerificationCode(email);
      setMessage(sent ? messages.verificationSent : messages.verificationError);
    } catch {
      setMessage(messages.verificationError);
    } finally {
      setBusy(false);
    }
  }

  async function verifyEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authClient) return;
    setBusy(true);
    setMessage("");
    try {
      const verified = await verifyEmailCode(email, code);
      if (!verified) {
        setMessage(messages.verificationError);
      } else {
        setCode("");
        setView("login");
        setMessage(messages.verificationSuccess);
      }
    } catch {
      setMessage(messages.verificationError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="jl-app" data-theme="light">
      {showGlobalHeader && (
        <header className="global-header">
          <div className="global-header__brand">
            {currentWorkspace
              ? <a href="/produtos" onClick={openProducts} title={messages.backToProducts}>
                <img src="/brand/jlproject-logo.svg" alt={messages.applicationName} />
              </a>
              : <img src="/brand/jlproject-logo.svg" alt={messages.applicationName} />}
            <span>{messages.headerSubtitle}</span>
          </div>
          <p className="global-header__greeting">
            {getGreeting(firstName ?? messages.greetingFallbackName, currentTime)}
          </p>
          <nav className="global-header__actions" aria-label={messages.headerActions}>
            {currentWorkspace && <a className="global-header__action" href="/produtos" onClick={openProducts}
              aria-current={activePath === "/produtos" ? "page" : undefined}>{messages.products}</a>}
            <button
              className="global-header__action"
              type="button"
              aria-label={messages.settings}
              aria-current={view === "settings" ? "page" : undefined}
              onClick={() => {
                setSettingsInitialTab("calendar");
                if (workspaceAvailable) navigate("/configuracoes");
                else {
                  pushRoute("/configuracoes");
                  setView("settings");
                }
              }}
            >
              {messages.settings}
            </button>
            <button
              className="global-header__action global-header__action--unavailable"
              type="button"
              disabled
              title={messages.featureNotAvailable}
              aria-label={messages.devloop}
              aria-describedby="header-feature-not-available"
            >
              {messages.devloop}
            </button>
            <button
              className="global-header__action global-header__logout"
              type="button"
              disabled={busy}
              onClick={() => { if (canLeavePage()) void signOut(); }}
            >
              {busy ? messages.signingOut : messages.signOutLabel}
            </button>
            <span id="header-feature-not-available" className="visually-hidden">
              {messages.featureNotAvailable}
            </span>
          </nav>
        </header>
      )}
      <main
        className={`application-shell${showGlobalHeader ? " application-shell--authenticated" : " application-shell--login"}`}
        aria-labelledby="application-title"
      >
      <section className={`application-card${showGlobalHeader ? "" : " application-card--login"}`}>
        {showGlobalHeader ? (
          <h1 id="application-title" className="visually-hidden">{messages.applicationName}</h1>
        ) : (
          <>
            <div className="login-branding">
              <img src="/brand/jlproject-logo.svg" alt={messages.applicationName} />
            </div>
            <h1 id="application-title">{authTitle}</h1>
            <p className="application-status">{messages.applicationStatus}</p>
          </>
        )}

        {view === "loading" && <p role="status">{messages.loading}</p>}

        {view === "restorationError" && (
          <>
            <div className="secondary-actions">
              <button className="jl-button jl-button--primary" type="button" disabled={busy} onClick={() => void refreshSession()}>{messages.retry}</button>
              <button type="button" disabled={busy || !authClient} onClick={() => void signOut()}>{messages.signOut}</button>
            </div>
          </>
        )}

        {view === "login" && (
          <>
            <form onSubmit={(event) => void signIn(event)}>
              <label htmlFor="email">{messages.email}</label>
              <input id="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
              <label htmlFor="password">{messages.password}</label>
              <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
              <button type="submit" disabled={busy || !authClient}>{busy ? messages.signingIn : messages.signIn}</button>
            </form>
            <div className="secondary-actions">
              <button type="button" disabled={busy} onClick={() => { setMessage(""); setView("recovery"); }}>{messages.forgotPassword}</button>
              <button type="button" disabled={busy} onClick={() => { setMessage(""); setView("verify"); }}>{messages.verifyEmail}</button>
            </div>
          </>
        )}

        {view === "recovery" && (
          <>
            <form onSubmit={(event) => void requestRecovery(event)}>
              <label htmlFor="recovery-email">{messages.email}</label>
              <input id="recovery-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
              <button type="submit" disabled={busy || !authClient}>{messages.recoveryButton}</button>
            </form>
            <button className="auth-return" type="button" disabled={busy} onClick={() => { setMessage(""); setView("login"); }}>{messages.backToLogin}</button>
          </>
        )}

        {view === "reset" && (
          <>
            {resetToken ? (
              <form onSubmit={(event) => void resetPassword(event)}>
                <label htmlFor="new-password">{messages.newPassword}</label>
                <input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
                <button type="submit" disabled={busy || !authClient}>{messages.resetButton}</button>
              </form>
            ) : <p role="alert">{messages.invalidResetLink}</p>}
            <button className="auth-return" type="button" disabled={busy} onClick={() => { setResetToken(null); window.history.replaceState(null, "", "/"); setView("login"); }}>{messages.backToLogin}</button>
          </>
        )}

        {view === "verify" && (
          <>
            <form onSubmit={(event) => void verifyEmail(event)}>
              <label htmlFor="verification-email">{messages.email}</label>
              <input id="verification-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
              <label htmlFor="verification-code">{messages.verificationCode}</label>
              <input id="verification-code" type="text" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(event) => setCode(event.target.value)} />
              <button type="submit" disabled={busy || !authClient}>{messages.confirmVerification}</button>
            </form>
            <div className="secondary-actions">
              <button type="button" disabled={busy || !email} onClick={() => void sendVerificationCode()}>{messages.sendVerificationCode}</button>
              <button type="button" disabled={busy} onClick={() => { setMessage(""); setView("login"); }}>{messages.backToLogin}</button>
            </div>
          </>
        )}

        {view === "products" && currentWorkspace && (
          <Products key={currentWorkspace.id} workspace={currentWorkspace}
            userId={authenticatedUserId} onAccessLost={refreshSession} />
        )}
        {view === "settings" && currentWorkspace && (
          <Settings workspace={currentWorkspace} adminWorkspace={adminWorkspace} initialTab={settingsInitialTab}
            onAccessLost={refreshSession} onBack={() => {
            if (!currentWorkspace) {
              window.history.replaceState(null, "", "/");
              setView("pending");
              return;
            }
            navigate("/produtos");
          }} />
        )}
        {view === "adminDenied" && (
          <>
            <h2>{messages.accessDenied}</h2>
            <button type="button" onClick={() => {
              if (currentWorkspace) {
                window.history.pushState(null, "", "/produtos");
                setView("products");
              } else setView("pending");
            }}>{messages.back}</button>
          </>
        )}
        {view === "pending" && (
          <>
            <h2>{messages.accessPendingTitle}</h2>
            <p>{messages.accessPendingBody}</p>
          </>
        )}

        {message && <p className="feedback" role="alert">{message}</p>}
      </section>
      </main>
    </div>
  );
}
